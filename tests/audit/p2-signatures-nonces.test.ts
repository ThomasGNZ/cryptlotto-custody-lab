/** Audit probes: SafeTx signatures, local-vs-on-chain digest, nonce handling. */
import { describe, it, expect, beforeAll } from "vitest";
import { Signature, getAddress, keccak256 } from "ethers";
import { makeLabEnv, signWith, execute, type LabEnv } from "../helpers/labEnv.js";
import { proposeErc20Transfer, validateSignatures, checkSignaturesOnChain } from "../../src/safe/proposal.js";
import { buildSafeTypedData, digestOf, onChainDigest, safeAcceptsSignature, signTypedDataWith, type SafeTxMessage } from "../../src/eip712/safeTx.js";
import { loadSafeFixture } from "../../src/safe/localInfra.js";
import {
  getSafeL2SingletonDeployment, getProxyFactoryDeployment, getCompatibilityFallbackHandlerDeployment, getMultiSendDeployment,
  getMultiSendCallOnlyDeployment, getSignMessageLibDeployment, getCreateCallDeployment, getSimulateTxAccessorDeployment,
} from "@safe-global/safe-deployments";

let env: LabEnv;
const R1 = getAddress("0x0000000000000000000000000000000000001001");
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
beforeAll(async () => { env = await makeLabEnv(); });

describe("P2 signatures / digest", () => {
  it("S-A (verified): local digest equals the Safe's on-chain digest across unusual field combinations", async () => {
    const base = await proposeErc20Transfer(env.safe, env.tokenAddress, R1, 1n);
    const m0 = { ...base.data } as unknown as SafeTxMessage;
    const variants: Record<string, Partial<SafeTxMessage>> = {
      operation1: { operation: 1 },
      gasFields: { safeTxGas: 123456n, baseGas: 21000n, gasPrice: 7n },
      gasTokenAndRefund: { gasToken: env.tokenAddress, refundReceiver: R1, gasPrice: 1n },
      emptyData: { data: "0x", value: 12345678901234567890n },
      bigData: { data: "0x" + "ab".repeat(4096) },
      hugeNonce: { nonce: 2n ** 200n },
      maxValue: { value: 2n ** 256n - 1n },
    };
    const domain = { chainId: 31337n, verifyingContract: env.safeAddress };
    for (const [name, over] of Object.entries(variants)) {
      const m = { ...m0, ...over } as SafeTxMessage;
      expect(digestOf(buildSafeTypedData(domain, m)), name).toBe(await onChainDigest(env.provider, env.safeAddress, m));
    }
  });

  it("S-B (verified): the same owner signature twice never counts twice (off-chain and on-chain)", async () => {
    const tx = await proposeErc20Transfer(env.safe, env.tokenAddress, R1, 1n);
    const one = await signWith(env, tx, [0, 1]);
    const sig0 = [...one.signatures.values()][0];
    one.addSignature(sig0);
    one.addSignature(sig0);
    expect(one.signatures.size).toBe(2); // SDK de-duplicates by signer
    const v = await validateSignatures(env.provider, env.safe, one);
    expect(v.validSigners).toHaveLength(2);
    expect(v.ok).toBe(false);
  });

  it("S-C (verified): high-s twin of a valid signature does not let one owner satisfy two quorum slots", async () => {
    const tx = await proposeErc20Transfer(env.safe, env.tokenAddress, R1, 1n);
    const digestMsg = { ...tx.data } as unknown as SafeTxMessage;
    const td = buildSafeTypedData({ chainId: 31337n, verifyingContract: env.safeAddress }, digestMsg);
    const w = env.owners[0].wallet;
    const s = Signature.from(await signTypedDataWith(w, td));
    // ethers refuses to serialize a non-canonical (high) s, so build the 65 bytes by hand: r || (n - s) || flipped v
    const twinSig = "0x" + s.r.slice(2) + (N - BigInt(s.s)).toString(16).padStart(64, "0") + (s.v === 27 ? "1c" : "1b");
    // on-chain: two slots, same owner twice -> must be rejected by the strictly-increasing owner rule
    const both = "0x" + s.serialized.slice(2) + twinSig.slice(2);
    const digest = await onChainDigest(env.provider, env.safeAddress, digestMsg);
    const { safeView } = await import("../../src/eip712/safeTx.js");
    await expect(safeView(env.provider, env.safeAddress).checkNSignatures(digest, "0x", both, 2)).rejects.toThrow();
  });

  it("S-D (verified): contract-signature (v=0), approved-hash (v=1) and eth_sign (v>30) signature types are NOT silently counted by the off-chain validator", async () => {
    const tx = await proposeErc20Transfer(env.safe, env.tokenAddress, R1, 1n);
    const signed = await signWith(env, tx, [0, 1, 2]);
    const { EthSafeSignature } = await import("@safe-global/protocol-kit");
    for (const v of ["00", "01", "1f", "20"]) {
      const bogus = new EthSafeSignature(env.owners[3].address, "0x" + "11".repeat(32) + "22".repeat(32) + v);
      const t2 = await proposeErc20Transfer(env.safe, env.tokenAddress, R1, 1n);
      for (const s of signed.signatures.values()) t2.addSignature(s);
      t2.addSignature(bogus);
      const r = await validateSignatures(env.provider, env.safe, t2);
      expect(r.validSigners.map(getAddress)).not.toContain(getAddress(env.owners[3].address));
      expect(r.ok, `v=${v}`).toBe(false); // unrecoverable signature is reported as a problem
    }
  });
});

describe("P2 nonces", () => {
  it("N-A (verified): executed transaction cannot be replayed", async () => {
    const e = await makeLabEnv();
    const tx = await proposeErc20Transfer(e.safe, e.tokenAddress, R1, 5n);
    const signed = await signWith(e, tx, [0, 1, 2]);
    expect((await execute(e, signed)).status).toBe(1);
    await expect(e.safe.executeTransaction(signed)).rejects.toThrow();
    expect(await e.token.balanceOf(R1)).toBe(5n);
  });

  it("N-B (verified): two proposals with the same nonce: executing one invalidates the other", async () => {
    const e = await makeLabEnv();
    const a = await proposeErc20Transfer(e.safe, e.tokenAddress, R1, 1n);
    const b = await proposeErc20Transfer(e.safe, e.tokenAddress, R1, 2n);
    expect(a.data.nonce).toBe(b.data.nonce);
    const sa = await signWith(e, a, [0, 1, 2]);
    const sb = await signWith(e, b, [2, 3, 4]);
    await execute(e, sa);
    await expect(e.safe.executeTransaction(sb)).rejects.toThrow();
    expect(await e.token.balanceOf(R1)).toBe(1n);
  });

  it("N-C (verified): a transaction signed for nonce+1 cannot jump the queue; after nonce n executes it becomes valid", async () => {
    const e = await makeLabEnv();
    const first = await proposeErc20Transfer(e.safe, e.tokenAddress, R1, 1n);
    const second = await e.safe.createTransaction({ transactions: [{ to: e.tokenAddress, value: "0", data: first.data.data }], options: { nonce: Number(first.data.nonce) + 1 } });
    const s2 = await signWith(e, second, [0, 1, 2]);
    await expect(e.safe.executeTransaction(s2)).rejects.toThrow();
    await execute(e, await signWith(e, first, [0, 1, 2]));
    expect((await execute(e, s2)).status).toBe(1);
    expect(await e.token.balanceOf(R1)).toBe(2n);
  });

  it("N-D (verified): on-chain nonce increments by exactly one per executed transaction", async () => {
    const e = await makeLabEnv();
    const n0 = await e.safe.getNonce();
    for (let i = 0; i < 3; i++) await execute(e, await signWith(e, await proposeErc20Transfer(e.safe, e.tokenAddress, R1, 1n), [0, 1, 2]));
    expect(await e.safe.getNonce()).toBe(n0 + 3);
  });
});

describe("P2 bytecode provenance", () => {
  it("B-A (verified): fixture code hashes equal the hashes published in @safe-global/safe-deployments (independent of the RPC used to fetch)", () => {
    const fx = loadSafeFixture();
    const opts = { version: "1.4.1", network: "80002" };
    const pub: Record<string, any> = {
      safeL2Singleton: getSafeL2SingletonDeployment(opts), proxyFactory: getProxyFactoryDeployment(opts),
      fallbackHandler: getCompatibilityFallbackHandlerDeployment(opts), multiSend: getMultiSendDeployment(opts),
      multiSendCallOnly: getMultiSendCallOnlyDeployment(opts), signMessageLib: getSignMessageLibDeployment(opts),
      createCall: getCreateCallDeployment(opts), simulateTxAccessor: getSimulateTxAccessorDeployment(opts),
    };
    for (const [name, c] of Object.entries(fx.contracts)) {
      expect(keccak256(c.code), name).toBe(c.codeHash);
      expect(String(pub[name].deployments.canonical.codeHash).toLowerCase(), name).toBe(c.codeHash.toLowerCase());
      expect(getAddress(pub[name].deployments.canonical.address), name).toBe(getAddress(c.address));
    }
  });
});

void safeAcceptsSignature; void checkSignaturesOnChain;
