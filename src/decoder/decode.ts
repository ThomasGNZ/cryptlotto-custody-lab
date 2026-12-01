import { Interface, getAddress } from "ethers";
import { decodeMultiSendData } from "@safe-global/protocol-kit";
import type { SafeTransaction } from "@safe-global/types-kit";
import { loadSafeFixture } from "../safe/localInfra.js";

const IFACE = new Interface([
  "function transfer(address to, uint256 amount)",
  "function approve(address spender, uint256 amount)",
  "function transferFrom(address from, address to, uint256 amount)",
  "function permit(address owner, address spender, uint256 value, uint256 deadline, uint8 v, bytes32 r, bytes32 s)",
  "function addOwnerWithThreshold(address owner, uint256 _threshold)",
  "function removeOwner(address prevOwner, address owner, uint256 _threshold)",
  "function swapOwner(address prevOwner, address oldOwner, address newOwner)",
  "function changeThreshold(uint256 _threshold)",
  "function enableModule(address module)",
  "function disableModule(address prevModule, address module)",
  "function setGuard(address guard)",
  "function setModuleGuard(address moduleGuard)",
  "function setFallbackHandler(address handler)",
  "function multiSend(bytes transactions)",
]);

export type Risk = "low" | "medium" | "high" | "critical";
export type Kind =
  | "eth.transfer"
  | "erc20.transfer"
  | "erc20.approve"
  | "erc20.transferFrom"
  | "erc20.permit"
  | "safe.addOwner"
  | "safe.removeOwner"
  | "safe.swapOwner"
  | "safe.changeThreshold"
  | "safe.enableModule"
  | "safe.disableModule"
  | "safe.setGuard"
  | "safe.setModuleGuard"
  | "safe.setFallbackHandler"
  | "multisend"
  | "unknown";

export interface DecodedCall {
  kind: Kind;
  operation: 0 | 1; // 0 CALL, 1 DELEGATECALL
  to: string;
  value: bigint;
  args: Record<string, string>;
  risk: Risk;
  flags: string[];
  inner?: DecodedCall[];
}

/** Approvals at or above this are treated as unlimited: no real token supply approaches 2^128 base units. */
const NEAR_UNLIMITED = 1n << 128n;

/** Decodes one call. `selfAddress` = the Safe itself (admin functions are self-calls). */
export function decodeCall(
  call: { to: string; value: string | bigint; data: string; operation?: number },
  selfAddress?: string,
): DecodedCall {
  const operation = (call.operation ?? 0) as 0 | 1;
  const base = { operation, to: getAddress(call.to), value: BigInt(call.value), flags: [] as string[] };
  if (operation === 1) base.flags.push("DELEGATECALL");
  if (!call.data || call.data === "0x") {
    return { ...base, kind: "eth.transfer", args: { to: base.to, value: base.value.toString() }, risk: operation === 1 ? "critical" : "low" };
  }
  let parsed;
  try {
    parsed = IFACE.parseTransaction({ data: call.data });
  } catch {
    parsed = null;
  }
  if (!parsed) {
    base.flags.push("UNKNOWN_SELECTOR");
    return { ...base, kind: "unknown", args: { selector: call.data.slice(0, 10) }, risk: operation === 1 ? "critical" : "high" };
  }
  const a = parsed.args;
  const selfCall = selfAddress ? getAddress(selfAddress) === base.to : false;
  const adminKinds: Record<string, [Kind, Risk]> = {
    addOwnerWithThreshold: ["safe.addOwner", "high"],
    removeOwner: ["safe.removeOwner", "high"],
    swapOwner: ["safe.swapOwner", "high"],
    changeThreshold: ["safe.changeThreshold", "high"],
    enableModule: ["safe.enableModule", "critical"],
    disableModule: ["safe.disableModule", "high"],
    setGuard: ["safe.setGuard", "critical"],
    setModuleGuard: ["safe.setModuleGuard", "critical"],
    setFallbackHandler: ["safe.setFallbackHandler", "critical"],
  };
  const name = parsed.name;
  let out: DecodedCall;
  if (name === "transfer") {
    out = { ...base, kind: "erc20.transfer", args: { to: getAddress(a[0]), amount: a[1].toString() }, risk: "medium" };
  } else if (name === "approve") {
    const unlimited = a[1] >= NEAR_UNLIMITED;
    if (unlimited) base.flags.push("UNLIMITED_ALLOWANCE");
    out = { ...base, kind: "erc20.approve", args: { spender: getAddress(a[0]), amount: a[1].toString() }, risk: unlimited ? "high" : "medium" };
  } else if (name === "transferFrom") {
    out = { ...base, kind: "erc20.transferFrom", args: { from: getAddress(a[0]), to: getAddress(a[1]), amount: a[2].toString() }, risk: "medium" };
  } else if (name === "permit") {
    const huge = a[2] >= NEAR_UNLIMITED;
    base.flags.push("ALLOWANCE_GRANT_VIA_PERMIT");
    if (huge) base.flags.push("UNLIMITED_ALLOWANCE");
    out = { ...base, kind: "erc20.permit", args: { owner: getAddress(a[0]), spender: getAddress(a[1]), value: a[2].toString() }, risk: huge ? "high" : "medium" };
  } else if (adminKinds[name]) {
    const [kind, risk] = adminKinds[name];
    if (!selfCall) base.flags.push("ADMIN_SELECTOR_NOT_SELF_CALL");
    const args: Record<string, string> = {};
    parsed.fragment.inputs.forEach((inp, i) => (args[inp.name] = String(a[i])));
    out = { ...base, kind, args, risk: selfCall ? risk : "critical" };
  } else if (name === "multiSend" && !isKnownMultiSend(call.to)) {
    // Same selector at an arbitrary address: NOT a real MultiSend, its inner calls must not be trusted/decoded as benign.
    base.flags.push("MULTISEND_SELECTOR_AT_UNKNOWN_TARGET");
    out = { ...base, kind: "unknown", args: { selector: call.data.slice(0, 10) }, risk: "critical" };
  } else if (name === "multiSend") {
    const inner = decodeMultiSendData(call.data).map((m) => decodeCall({ to: m.to, value: m.value, data: m.data, operation: m.operation }, selfAddress));
    const worst = inner.reduce<Risk>((w, c) => rank(c.risk) > rank(w) ? c.risk : w, "low");
    out = { ...base, kind: "multisend", args: { count: String(inner.length) }, inner, risk: worst };
  } else {
    out = { ...base, kind: "unknown", args: {}, risk: "high" };
  }
  if (operation === 1 && out.kind !== "multisend") out.risk = "critical";
  return out;
}

/** Canonical Safe v1.4.1 MultiSend / MultiSendCallOnly (same address on every chain where Safe is canonical). */
const KNOWN_MULTISEND = new Set<string>(
  Object.entries(loadSafeFixture().contracts).filter(([k]) => k === "multiSend" || k === "multiSendCallOnly").map(([, c]) => getAddress(c.address)),
);
/** Register the (canonical) MultiSend/MultiSendCallOnly addresses for this chain. */
export function registerKnownMultiSend(...addresses: string[]) {
  addresses.forEach((x) => KNOWN_MULTISEND.add(getAddress(x)));
}
/** Canonical MultiSend/MultiSendCallOnly addresses (plus any registered). */
export function knownMultiSendAddresses(): string[] {
  return [...KNOWN_MULTISEND];
}
function isKnownMultiSend(a: string) {
  return KNOWN_MULTISEND.has(getAddress(a));
}
const rank = (r: Risk) => ({ low: 0, medium: 1, high: 2, critical: 3 })[r];

export function decodeSafeTx(tx: SafeTransaction, selfAddress?: string): DecodedCall {
  const d = tx.data;
  return decodeCall({ to: d.to, value: d.value, data: d.data, operation: d.operation }, selfAddress);
}
