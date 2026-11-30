/** Audit probes: decoder/policy bypasses, hardware adapter downgrade, evidence generation. */
import { describe, it, expect } from "vitest";
import { Interface, MaxUint256, getAddress, Wallet } from "ethers";
import { readFileSync, existsSync, unlinkSync } from "node:fs";
import { decodeCall, registerKnownMultiSend } from "../../src/decoder/decode.js";
import { evaluatePolicy, type Policy } from "../../src/security/txPolicy.js";
import { loadSafeFixture } from "../../src/safe/localInfra.js";
import { LedgerAdapter, type LedgerEthClient } from "../../src/hardware/adapters.js";
import { BlindSigningRefusedError, type TypedDataPayload } from "../../src/hardware/types.js";
import { newLabWallet } from "../../src/safe/labSafe.js";
import * as recorder from "../../src/evidence/recorder.js";

const TOKEN = getAddress("0x00000000000000000000000000000000000000a1");
const GOOD = getAddress("0x0000000000000000000000000000000000001001");
const EVIL = getAddress("0x00000000000000000000000000000000000bad01");
const SAFE = getAddress("0x00000000000000000000000000000000000005af");
const erc20 = new Interface(["function transfer(address,uint256)", "function approve(address,uint256)", "function increaseAllowance(address,uint256)"]);
const permit = new Interface(["function permit(address,address,uint256,uint256,uint8,bytes32,bytes32)"]);
const policy: Policy = { tokens: [TOKEN], recipients: [GOOD], maxAmount: 10n, allowDelegateCall: false, allowAdmin: false, allowApprovals: false };
registerKnownMultiSend(...Object.values(loadSafeFixture().contracts).filter((_c, i) => i >= 0).map((c) => c.address).filter((a) => /^0x/.test(a)).slice(3, 5)); // multiSend, multiSendCallOnly

/** Packed MultiSend payload with one allow-listed transfer. */
function multiSendPayload(): string {
  const inner = erc20.encodeFunctionData("transfer", [GOOD, 1n]);
  const hex = (n: bigint, bytes: number) => n.toString(16).padStart(bytes * 2, "0");
  const packed = "00" + TOKEN.slice(2) + hex(0n, 32) + hex(BigInt((inner.length - 2) / 2), 32) + inner.slice(2);
  return new Interface(["function multiSend(bytes)"]).encodeFunctionData("multiSend", ["0x" + packed]);
}

describe("P3 decoder / policy", () => {
  it("D-A: a CALL to an arbitrary contract exposing a multiSend(bytes) selector must NOT be decoded as a benign MultiSend", () => {
    const d = decodeCall({ to: EVIL, value: 0n, data: multiSendPayload(), operation: 0 }, SAFE);
    expect(evaluatePolicy(d, policy).length).toBeGreaterThan(0);
  });
  it("D-B: a permit() call (an allowance grant) is flagged by default policy", () => {
    const data = permit.encodeFunctionData("permit", [SAFE, EVIL, MaxUint256, 2n ** 40n, 27, "0x" + "11".repeat(32), "0x" + "22".repeat(32)]);
    expect(evaluatePolicy(decodeCall({ to: TOKEN, value: 0n, data }, SAFE), policy).length).toBeGreaterThan(0);
  });
  it("D-C: near-unlimited approvals (>= 2^255) are flagged UNLIMITED_ALLOWANCE and high risk", () => {
    for (const amt of [2n ** 255n, MaxUint256 - 1n, 2n ** 128n]) {
      const d = decodeCall({ to: TOKEN, value: 0n, data: erc20.encodeFunctionData("approve", [EVIL, amt]) }, SAFE);
      expect(d.flags, String(amt)).toContain("UNLIMITED_ALLOWANCE");
      expect(d.risk).toBe("high");
    }
  });
  it("D-D (verified): increaseAllowance and other unknown selectors are flagged by policy", () => {
    const d = decodeCall({ to: TOKEN, value: 0n, data: erc20.encodeFunctionData("increaseAllowance", [EVIL, 1n]) }, SAFE);
    expect(evaluatePolicy(d, policy).map((f) => f.rule)).toContain("no-unknown-call");
  });
});

const payload: TypedDataPayload = {
  domain: { chainId: 80002n, verifyingContract: "0x00000000000000000000000000000000000000aa" },
  types: { SafeTx: [{ name: "to", type: "address" }, { name: "nonce", type: "uint256" }] },
  primaryType: "SafeTx",
  message: { to: "0x00000000000000000000000000000000000000bb", nonce: 0n },
};
function ledgerFailing(w: Wallet, err: Error) {
  const calls: string[] = [];
  const client: LedgerEthClient = {
    async getAddress() { return { address: w.address, publicKey: "0x" }; },
    async getAppConfiguration() { return { version: "x", arbitraryDataEnabled: 0 }; },
    async signEIP712Message() { calls.push("full"); throw err; },
    async signEIP712HashedMessage() { calls.push("hash"); throw new Error("should not be reached"); },
  };
  return { client, calls };
}

describe("P3 hardware adapter", () => {
  it("H-A: a transport error (not an 'unsupported' error) must NOT trigger a silent downgrade to blind hash signing", async () => {
    const w = newLabWallet();
    const { client, calls } = ledgerFailing(w, new Error("transport closed unexpectedly"));
    await expect(new LedgerAdapter(client).signTypedData(payload, { allowBlindHash: true, expectedAddress: w.address })).rejects.toThrow(/transport closed/);
    expect(calls).not.toContain("hash");
  });
  it("H-B: without allowBlindHash the ORIGINAL error is reported, not a misleading 'blind signing refused'", async () => {
    const w = newLabWallet();
    const { client } = ledgerFailing(w, new Error("device locked"));
    const err = await new LedgerAdapter(client).signTypedData(payload, { expectedAddress: w.address }).catch((e) => e);
    expect(err).not.toBeInstanceOf(BlindSigningRefusedError);
    expect(String(err.message)).toMatch(/device locked/);
  });
});

describe("P3 evidence generation", () => {
  const meta = { test_id: "TEST-AUDIT-PROBE", description: "probe", objective: "probe", preconditions: [], input_data: "-", procedure: [], expected: "-" };
  const probeFile = new URL("../../evidence/test-results/TEST-AUDIT-PROBE.json", import.meta.url);
  const cleanup = () => existsSync(probeFile) && unlinkSync(probeFile);

  it("E-A: evidence records carry the git commit (and dirty flag) that produced them", () => {
    try {
      recorder.recordNotRun(meta, "NOT TESTED", "probe", []);
      const j = JSON.parse(readFileSync(probeFile, "utf8"));
      expect(j.git_commit).toMatch(/^[0-9a-f]{40}$/);
      expect(typeof j.git_dirty).toBe("boolean");
    } finally { cleanup(); }
  });
  it("E-B: URLs (which may embed API keys) are redacted before error text is stored in evidence", () => {
    const redact = (recorder as unknown as { redactUrls?: (s: string) => string }).redactUrls;
    expect(typeof redact).toBe("function");
    const out = redact!("failed: https://polygon-amoy.g.alchemy.com/v2/SUPERSECRETKEY123 (status 401) and http://127.0.0.1:8545/x");
    expect(out).not.toMatch(/SUPERSECRETKEY123/);
    expect(out).toMatch(/alchemy.com/);
  });
  it("E-B2: writeRecord redacts URL path secrets inside any stored field", () => {
    try {
      recorder.recordNotRun(meta, "NOT TESTED", "rpc error at https://rpc.example.org/v2/APIKEY_ABC123", []);
      expect(readFileSync(probeFile, "utf8")).not.toMatch(/APIKEY_ABC123/);
    } finally { cleanup(); }
  });
  it("E-C: a CusTest whose registered cases did not all run cannot be recorded as PASS", () => {
    const C = (recorder as unknown as { CusTest: new (m: unknown) => any }).CusTest;
    expect(typeof C.prototype.incompleteReason).toBe("function");
    try {
      const t = new C(meta);
      t.finish(); // nothing registered / executed
      expect(JSON.parse(readFileSync(probeFile, "utf8")).status).not.toBe("PASS");
    } finally { cleanup(); }
  });
});
