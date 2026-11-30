import { getAddress } from "ethers";
import type { DecodedCall } from "../decoder/decode.js";

export interface Policy {
  /** Allowed ERC-20 token contracts. */
  tokens: string[];
  /** Allowed recipients for transfers. */
  recipients: string[];
  /** Max per-transfer amount (token base units). */
  maxAmount: bigint;
  allowDelegateCall: boolean;
  allowAdmin: boolean;
  allowApprovals: boolean;
  /** Max inner calls of a MultiSend (default 25): bounds gas/DoS and review burden. */
  maxBatchSize?: number;
  /** When approvals are allowed, the largest permitted approve/permit amount. */
  maxApproval?: bigint;
  /** Zero-amount transfers are address-poisoning vectors; refused unless explicitly allowed. */
  allowZeroTransfers?: boolean;
}

export interface Finding {
  rule: string;
  detail: string;
}

/** Returns findings; empty array means the decoded transaction satisfies the policy. */
export function evaluatePolicy(d: DecodedCall, p: Policy): Finding[] {
  const f: Finding[] = [];
  const leaf = d.kind === "multisend" ? d.inner ?? [] : [d];
  if (d.kind === "multisend" && leaf.length > (p.maxBatchSize ?? 25)) f.push({ rule: "batch-too-large", detail: `${leaf.length} inner calls > ${p.maxBatchSize ?? 25}` });
  if (d.kind === "multisend" && leaf.length === 0) f.push({ rule: "empty-batch", detail: "MultiSend with no inner calls" });
  if (d.operation === 1 && d.kind !== "multisend") f.push({ rule: "no-delegatecall", detail: `DELEGATECALL to ${d.to}` });
  if (d.kind === "multisend" && d.flags.includes("DELEGATECALL") && d.risk === "critical") f.push({ rule: "no-delegatecall", detail: `DELEGATECALL to unknown multisend ${d.to}` });
  const tokens = p.tokens.map(getAddress);
  const recips = p.recipients.map(getAddress);
  for (const c of leaf) {
    if (c.operation === 1 && !p.allowDelegateCall) f.push({ rule: "no-delegatecall", detail: `inner DELEGATECALL to ${c.to}` });
    if (c.kind.startsWith("safe.") && !p.allowAdmin) f.push({ rule: "no-admin", detail: c.kind });
    if (c.kind === "unknown") f.push({ rule: "no-unknown-call", detail: `${c.to} ${c.args.selector ?? ""}` });
    if (c.kind === "eth.transfer" && c.value > 0n) f.push({ rule: "no-native-value", detail: `${c.value} wei to ${c.to}` });
    if (c.kind === "erc20.approve" && !p.allowApprovals) f.push({ rule: "no-approve", detail: `approve ${c.args.spender}` });
    if (c.kind === "erc20.permit" && !p.allowApprovals) f.push({ rule: "no-permit", detail: `permit spender ${c.args.spender} value ${c.args.value}` });
    if (c.flags.includes("UNLIMITED_ALLOWANCE") && !p.allowApprovals) f.push({ rule: "no-unlimited-allowance", detail: c.kind });
    if ((c.kind === "erc20.approve" || c.kind === "erc20.permit") && p.allowApprovals && p.maxApproval !== undefined) {
      if (BigInt(c.args.amount ?? c.args.value) > p.maxApproval) f.push({ rule: "approval-over-cap", detail: `${c.args.amount ?? c.args.value} > ${p.maxApproval}` });
    }
    if (c.kind === "erc20.transferFrom") f.push({ rule: "no-transferFrom", detail: `from ${c.args.from}` });
    if (c.kind === "erc20.transfer") {
      if (!tokens.includes(c.to)) f.push({ rule: "token-allowlist", detail: `token ${c.to}` });
      if (!recips.includes(getAddress(c.args.to))) f.push({ rule: "recipient-allowlist", detail: `recipient ${c.args.to}` });
      if (BigInt(c.args.amount) === 0n && !p.allowZeroTransfers) f.push({ rule: "no-zero-transfer", detail: `0 to ${c.args.to}` });
      if (BigInt(c.args.amount) > p.maxAmount) f.push({ rule: "max-amount", detail: `${c.args.amount} > ${p.maxAmount}` });
    }
  }
  return f;
}

/** Compares what the operator INTENDED with what a proposal actually decodes to. */
export interface TransferIntent {
  token: string;
  to: string;
  amount: bigint;
}

export function verifyTransferIntent(d: DecodedCall, intent: TransferIntent): Finding[] {
  const f: Finding[] = [];
  if (d.kind !== "erc20.transfer") return [{ rule: "intent-kind", detail: `expected erc20.transfer, got ${d.kind}` }];
  if (d.operation !== 0) f.push({ rule: "intent-operation", detail: "not a CALL" });
  if (getAddress(d.to) !== getAddress(intent.token)) f.push({ rule: "intent-token", detail: `${d.to} != ${intent.token}` });
  if (getAddress(d.args.to) !== getAddress(intent.to)) f.push({ rule: "intent-recipient", detail: `${d.args.to} != ${intent.to}` });
  if (BigInt(d.args.amount) !== intent.amount) f.push({ rule: "intent-amount", detail: `${d.args.amount} != ${intent.amount}` });
  if (d.value !== 0n) f.push({ rule: "intent-value", detail: `native value ${d.value}` });
  return f;
}
