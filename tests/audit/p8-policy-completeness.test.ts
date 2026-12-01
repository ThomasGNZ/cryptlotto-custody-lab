/** Policy engine completeness: allowances, zero transfers, batches, CALL/DELEGATECALL, modules and guards. */
import { describe, it, expect } from "vitest";
import { Interface, MaxUint256, getAddress } from "ethers";
import { decodeCall } from "../../src/decoder/decode.js";
import { evaluatePolicy, type Policy } from "../../src/security/txPolicy.js";
import { loadSafeFixture } from "../../src/safe/localInfra.js";

const SAFE = getAddress("0x00000000000000000000000000000000000005af");
const TOKEN = getAddress("0x00000000000000000000000000000000000000a1");
const GOOD = getAddress("0x0000000000000000000000000000000000001001");
const EVIL = getAddress("0x00000000000000000000000000000000000bad01");
const fx = loadSafeFixture().contracts;
const base: Policy = { tokens: [TOKEN], recipients: [GOOD], maxAmount: 1_000n, allowDelegateCall: false, allowAdmin: false, allowApprovals: false };
const rules = (to: string, data: string, op = 0, pol: Policy = base, value = 0n) => evaluatePolicy(decodeCall({ to, value, data, operation: op }, SAFE), pol).map((f) => f.rule);

const admin = new Interface([
  "function addOwnerWithThreshold(address owner, uint256 _threshold)", "function removeOwner(address prevOwner, address owner, uint256 _threshold)",
  "function swapOwner(address prevOwner, address oldOwner, address newOwner)", "function changeThreshold(uint256 _threshold)",
  "function enableModule(address module)", "function disableModule(address prevModule, address module)",
  "function setGuard(address guard)", "function setModuleGuard(address moduleGuard)", "function setFallbackHandler(address handler)",
]);
const ADMIN_CALLS: [string, unknown[]][] = [
  ["addOwnerWithThreshold", [EVIL, 3]], ["removeOwner", [GOOD, EVIL, 3]], ["swapOwner", [GOOD, TOKEN, EVIL]], ["changeThreshold", [1]],
  ["enableModule", [EVIL]], ["disableModule", [GOOD, EVIL]], ["setGuard", [EVIL]], ["setModuleGuard", [EVIL]], ["setFallbackHandler", [EVIL]],
];
const MODULE_GUARD_FALLBACK = ["enableModule", "setGuard", "setModuleGuard", "setFallbackHandler"];

describe("P8 CALL vs DELEGATECALL", () => {
  it("DELEGATECALL is refused by default for any target", () => {
    expect(rules(EVIL, "0x", 1)).toContain("no-delegatecall");
    expect(rules(fx.multiSendCallOnly.address, "0x", 1)).toContain("no-delegatecall");
  });
  it("even when DELEGATECALL is allowed, an arbitrary target is NOT (only an allow-listed target such as the canonical MultiSend)", () => {
    const pol = { ...base, allowDelegateCall: true };
    expect(rules(EVIL, "0x", 1, pol)).toContain("delegatecall-target-not-allowed");
    expect(rules(EVIL, admin.encodeFunctionData("changeThreshold", [1]), 1, { ...pol, allowAdmin: true })).toContain("delegatecall-target-not-allowed");
    const ms = new Interface(["function multiSend(bytes)"]).encodeFunctionData("multiSend", ["0x"]);
    expect(rules(fx.multiSend.address, ms, 1, pol)).not.toContain("delegatecall-target-not-allowed");
  });
  it("an explicit delegate-call allow-list is honoured and case-insensitive", () => {
    const pol = { ...base, allowDelegateCall: true, delegateCallTargets: [EVIL.toLowerCase()] };
    expect(rules(EVIL, "0x", 1, pol)).not.toContain("delegatecall-target-not-allowed");
    expect(rules(GOOD, "0x", 1, pol)).toContain("delegatecall-target-not-allowed");
  });
});

describe("P8 modules, guards, fallback handler and owner management", () => {
  for (const [fn, args] of ADMIN_CALLS) {
    it(`${fn}: flagged by default and decoded as high/critical risk`, () => {
      const data = admin.encodeFunctionData(fn, args);
      expect(rules(SAFE, data)).toContain("no-admin");
      const d = decodeCall({ to: SAFE, value: 0n, data }, SAFE);
      expect(["high", "critical"]).toContain(d.risk);
      expect(d.kind.startsWith("safe.")).toBe(true);
    });
    it(`${fn}: the same selector sent to a NON-Safe address is critical (spoofed admin call)`, () => {
      const d = decodeCall({ to: EVIL, value: 0n, data: admin.encodeFunctionData(fn, args) }, SAFE);
      expect(d.risk).toBe("critical");
      expect(d.flags).toContain("ADMIN_SELECTOR_NOT_SELF_CALL");
    });
  }
  for (const fn of MODULE_GUARD_FALLBACK) {
    it(`${fn}: still refused when generic admin operations are allowed (modules/guards/fallback bypass or brick the quorum)`, () => {
      const data = admin.encodeFunctionData(fn, ADMIN_CALLS.find(([n]) => n === fn)![1]);
      expect(rules(SAFE, data, 0, { ...base, allowAdmin: true })).toContain("no-module-guard-fallback");
      expect(rules(SAFE, data, 0, { ...base, allowAdmin: true, allowModulesAndGuards: true })).not.toContain("no-module-guard-fallback");
    });
  }
  it("owner/threshold management passes when generic admin is allowed (no module/guard rule)", () => {
    for (const fn of ["addOwnerWithThreshold", "removeOwner", "swapOwner", "changeThreshold", "disableModule"]) {
      const data = admin.encodeFunctionData(fn, ADMIN_CALLS.find(([n]) => n === fn)![1]);
      expect(rules(SAFE, data, 0, { ...base, allowAdmin: true }), fn).toEqual([]);
    }
  });
});

describe("P8 allowances, zero transfers, batches (regression)", () => {
  const erc20 = new Interface(["function transfer(address,uint256)", "function approve(address,uint256)", "function increaseAllowance(address,uint256)"]);
  it("approve is refused by default; unlimited/near-unlimited flagged; increaseAllowance is unknown", () => {
    expect(rules(TOKEN, erc20.encodeFunctionData("approve", [GOOD, 1n]))).toContain("no-approve");
    expect(rules(TOKEN, erc20.encodeFunctionData("approve", [GOOD, MaxUint256]))).toContain("no-unlimited-allowance");
    expect(rules(TOKEN, erc20.encodeFunctionData("increaseAllowance", [GOOD, 1n]))).toContain("no-unknown-call");
  });
  it("native value attached to a NON-ETH call (token.transfer / approve / admin / unknown with msg.value) is refused", () => {
    expect(rules(TOKEN, erc20.encodeFunctionData("transfer", [GOOD, 1n]), 0, base, 10n ** 18n)).toContain("no-native-value");
    expect(rules(TOKEN, erc20.encodeFunctionData("approve", [GOOD, 1n]), 0, { ...base, allowApprovals: true }, 1n)).toContain("no-native-value");
    expect(rules(SAFE, admin.encodeFunctionData("changeThreshold", [2]), 0, { ...base, allowAdmin: true }, 1n)).toContain("no-native-value");
    expect(rules(EVIL, "0xdeadbeef00", 0, base, 1n)).toContain("no-native-value");
    // control: the same call without value has no such finding
    expect(rules(TOKEN, erc20.encodeFunctionData("transfer", [GOOD, 1n]))).not.toContain("no-native-value");
  });
  it("zero-amount transfer refused; transfer to a non-allow-listed recipient refused", () => {
    expect(rules(TOKEN, erc20.encodeFunctionData("transfer", [GOOD, 0n]))).toContain("no-zero-transfer");
    expect(rules(TOKEN, erc20.encodeFunctionData("transfer", [EVIL, 1n]))).toContain("recipient-allowlist");
  });
});
