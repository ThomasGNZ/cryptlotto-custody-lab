/** Phase 3 re-audit: policy additions, and every send point of the Safe helpers refuses unguarded providers. */
import { describe, it, expect } from "vitest";
import { Interface, JsonRpcProvider, MaxUint256, getAddress } from "ethers";
import { decodeCall } from "../../src/decoder/decode.js";
import { evaluatePolicy, type Policy } from "../../src/security/txPolicy.js";
import { loadSafeFixture, installSafeInfra } from "../../src/safe/localInfra.js";
import { connectLabSafe, deployLabSafe, fundLocal, newLabWallet, createLabOwners } from "../../src/safe/labSafe.js";
import { LOCAL_URL } from "../helpers/anvil.js";
import { NetworkGuardError } from "../../src/security/networkGuard.js";

const TOKEN = getAddress("0x00000000000000000000000000000000000000a1");
const GOOD = getAddress("0x0000000000000000000000000000000000001001");
const SAFE = getAddress("0x00000000000000000000000000000000000005af");
const erc20 = new Interface(["function transfer(address,uint256)", "function approve(address,uint256)"]);
const base: Policy = { tokens: [TOKEN], recipients: [GOOD], maxAmount: 1_000n, allowDelegateCall: false, allowAdmin: false, allowApprovals: false };

function multiSend(n: number, op = 0): string {
  const hex = (x: bigint, b: number) => x.toString(16).padStart(b * 2, "0");
  const inner = erc20.encodeFunctionData("transfer", [GOOD, 1n]).slice(2);
  const one = hex(BigInt(op), 1) + TOKEN.slice(2) + hex(0n, 32) + hex(BigInt(inner.length / 2), 32) + inner;
  return new Interface(["function multiSend(bytes)"]).encodeFunctionData("multiSend", ["0x" + one.repeat(n)]);
}

describe("P6 policy additions", () => {
  const ms = loadSafeFixture().contracts.multiSendCallOnly.address;
  it("batch size is bounded (default 25, configurable)", () => {
    expect(evaluatePolicy(decodeCall({ to: ms, value: 0n, data: multiSend(25), operation: 1 }, SAFE), base)).toEqual([]);
    const big = evaluatePolicy(decodeCall({ to: ms, value: 0n, data: multiSend(26), operation: 1 }, SAFE), base);
    expect(big.map((f) => f.rule)).toContain("batch-too-large");
    expect(evaluatePolicy(decodeCall({ to: ms, value: 0n, data: multiSend(3), operation: 1 }, SAFE), { ...base, maxBatchSize: 2 }).map((f) => f.rule)).toContain("batch-too-large");
  });
  it("zero-amount transfers (address poisoning) are refused unless allowed", () => {
    const d = decodeCall({ to: TOKEN, value: 0n, data: erc20.encodeFunctionData("transfer", [GOOD, 0n]) }, SAFE);
    expect(evaluatePolicy(d, base).map((f) => f.rule)).toContain("no-zero-transfer");
    expect(evaluatePolicy(d, { ...base, allowZeroTransfers: true })).toEqual([]);
  });
  it("when approvals are allowed, an approval cap applies (and unlimited stays flagged only when approvals are NOT allowed)", () => {
    const pol = { ...base, allowApprovals: true, maxApproval: 500n };
    const ok = decodeCall({ to: TOKEN, value: 0n, data: erc20.encodeFunctionData("approve", [GOOD, 500n]) }, SAFE);
    const over = decodeCall({ to: TOKEN, value: 0n, data: erc20.encodeFunctionData("approve", [GOOD, 501n]) }, SAFE);
    const inf = decodeCall({ to: TOKEN, value: 0n, data: erc20.encodeFunctionData("approve", [GOOD, MaxUint256]) }, SAFE);
    expect(evaluatePolicy(ok, pol)).toEqual([]);
    expect(evaluatePolicy(over, pol).map((f) => f.rule)).toContain("approval-over-cap");
    expect(evaluatePolicy(inf, pol).map((f) => f.rule)).toContain("approval-over-cap");
  });
  it("an inner DELEGATECALL inside a known MultiSend is still flagged (regression)", () => {
    const d = decodeCall({ to: loadSafeFixture().contracts.multiSend.address, value: 0n, data: multiSend(1, 1), operation: 1 }, SAFE);
    expect(evaluatePolicy(d, base).map((f) => f.rule)).toContain("no-delegatecall");
  });
});

describe("P6 every send point refuses an unguarded provider", () => {
  const plain = () => new JsonRpcProvider(LOCAL_URL, 31337, { staticNetwork: true });
  it("installSafeInfra, fundLocal, deployLabSafe and connectLabSafe throw NetworkGuardError", async () => {
    await expect(installSafeInfra(plain() as never)).rejects.toThrow(NetworkGuardError);
    await expect(fundLocal(plain() as never, newLabWallet().address)).rejects.toThrow(NetworkGuardError);
    await expect(deployLabSafe(plain() as never, newLabWallet(), { owners: createLabOwners().map((o) => o.address), threshold: 3 })).rejects.toThrow(NetworkGuardError);
    await expect(connectLabSafe(plain() as never, GOOD, newLabWallet())).rejects.toThrow(NetworkGuardError);
  });
});
