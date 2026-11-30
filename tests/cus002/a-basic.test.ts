import { describe, expect, beforeAll, afterAll } from "vitest";
import { Wallet, getAddress } from "ethers";
import { CusTest } from "../../src/evidence/recorder.js";
import { makeLabEnv, signWith, execute, type LabEnv } from "../helpers/labEnv.js";
import { connectLabSafe, newLabWallet, SAFE_VERSION } from "../../src/safe/labSafe.js";
import { proposeErc20Transfer, validateSignatures } from "../../src/safe/proposal.js";
import {
  buildSafeTypedData, digestOf, domainSeparatorOf, messageFromTx, onChainDigest, recoverSigner,
  safeAcceptsSignature, safeView, signTypedDataWith,
} from "../../src/eip712/safeTx.js";
import { decodeSafeTx } from "../../src/decoder/decode.js";
import { evaluatePolicy, verifyTransferIntent, type Policy } from "../../src/security/txPolicy.js";

let env: LabEnv;
const recipient = getAddress("0x1000000000000000000000000000000000000001");
const attacker = getAddress("0x00000000000000000000000000000000000BAD01");

beforeAll(async () => {
  env = await makeLabEnv();
});

const policy = (): Policy => ({
  tokens: [env.tokenAddress], recipients: [recipient], maxAmount: 10_000_000n,
  allowDelegateCall: false, allowAdmin: false, allowApprovals: false,
});

const base = {
  network: "Local anvil (EVM, chain 31337)",
  chain_id: 31337,
  limitations: ["Software lab wallets only: no hardware device involved", "Local anvil, not yet executed on Polygon Amoy"],
};

const T003 = new CusTest({
  ...base, test_id: "TEST-003", description: "Connection to Safe 3/5",
  objective: "Connect to the lab Safe and verify owners, threshold, version, chain and code",
  preconditions: ["anvil 31337 running", "Safe v1.4.1 bytecode installed", "Safe deployed with 5 lab owners, threshold 3"],
  input_data: "5 ephemeral lab owner addresses, threshold 3",
  procedure: ["Init protocol-kit with safeAddress", "Read owners/threshold/version/nonce", "Try connecting to an address that is not a Safe"],
  expected: "Owners and threshold match; non-Safe address is rejected",
});
const T004 = new CusTest({
  ...base, test_id: "TEST-004", description: "SafeTx EIP-712 signature",
  objective: "Owners sign a SafeTx; signatures recover to owners; 3 valid signatures execute",
  preconditions: ["TEST-003 environment"], input_data: "ERC-20 transfer proposal, owners 0,2,4",
  procedure: ["Build proposal", "Sign with 3 owners", "Independent recovery with ethers", "Execute"],
  expected: "Recovered signers == owners; execution succeeds",
});
const T005 = new CusTest({
  ...base, test_id: "TEST-005", description: "EIP-712 domain verification",
  objective: "Domain separator/digest equal the Safe's on-chain values; wrong domains rejected",
  preconditions: ["TEST-003 environment"], input_data: "chainId, Safe address; wrong chain 137, other address",
  procedure: ["Compare domainSeparator and digest with Safe", "Sign under wrong chainId / verifyingContract / primaryType", "Ask Safe to accept"],
  expected: "Correct domain accepted; all wrong domains rejected with GS026",
});
const T006 = new CusTest({
  ...base, test_id: "TEST-006", description: "ERC-20 transfer via Safe",
  objective: "Execute an ERC-20 transfer with exactly the threshold of signatures",
  preconditions: ["Safe holds LABX"], input_data: "5 LABX (6 dec) to allowlisted recipient",
  procedure: ["Propose", "Decode and check policy", "Sign 3/5", "Execute", "Check balances"],
  expected: "Balances change by exactly the amount; 2 signatures insufficient",
});
const T007 = new CusTest({
  ...base, test_id: "TEST-007", description: "Recipient and amount alteration",
  objective: "Altered recipient/amount after signing cannot execute and is detectable by decoding",
  preconditions: ["Signed proposal"], input_data: "Signed transfer; tampered recipient; tampered amount",
  procedure: ["Sign legit tx", "Reuse signatures on tampered tx", "Attempt execute", "Decode and compare to intent"],
  expected: "Execution reverts; balances unchanged; intent check flags recipient/amount",
});

describe("CUS-002 A: connection, signing, domain, ERC-20, tamper", () => {
  T003.it("connects, owners/threshold/version match, non-Safe rejected", async (ev) => {
    const s = await connectLabSafe(env.provider, env.safeAddress, env.owners[1].wallet);
    const owners = (await s.getOwners()).map(getAddress).sort();
    expect(owners).toEqual(env.owners.map((o) => getAddress(o.address)).sort());
    expect(await s.getThreshold()).toBe(3);
    expect(s.getContractVersion()).toBe(SAFE_VERSION);
    expect(BigInt((await env.provider.getNetwork()).chainId)).toBe(31337n);
    ev("owners", owners); ev("threshold", 3); ev("nonce", await s.getNonce()); ev("version", SAFE_VERSION);
    await expect(connectLabSafe(env.provider, getAddress(Wallet.createRandom().address), env.owners[0].wallet)).rejects.toThrow();
    ev("non_safe_address_rejected", true);
  });

  T004.it("3 owners sign SafeTx, ethers recovers owners, Safe executes", async (ev) => {
    const tx = await proposeErc20Transfer(env.safe, env.tokenAddress, recipient, 1_000_000n);
    const signed = await signWith(env, tx, [0, 2, 4]);
    const v = await validateSignatures(env.provider, env.safe, signed);
    expect(v.problems).toEqual([]);
    const expectOwners = [0, 2, 4].map((i) => getAddress(env.owners[i].address)).sort();
    expect(v.validSigners.map(getAddress).sort()).toEqual(expectOwners);
    const r = await execute(env, signed);
    expect(r.status).toBe(1);
    ev("signers", expectOwners); ev("tx_hash", r.hash); ev("safeTxHash", await env.safe.getTransactionHash(tx));
  });

  T005.it("domain separator and digest equal on-chain; wrong domains rejected", async (ev) => {
    const tx = await proposeErc20Transfer(env.safe, env.tokenAddress, recipient, 2_000_000n);
    const m = messageFromTx(tx);
    const td = buildSafeTypedData({ chainId: 31337n, verifyingContract: env.safeAddress }, m);
    expect(domainSeparatorOf(td)).toBe(await safeView(env.provider, env.safeAddress).domainSeparator());
    expect(digestOf(td)).toBe(await onChainDigest(env.provider, env.safeAddress, m));
    const w = env.owners[0].wallet;
    const good = await safeAcceptsSignature(env.provider, env.safeAddress, m, await signTypedDataWith(w, td));
    expect(good.accepted).toBe(true);
    const wrongs = {
      chain137: buildSafeTypedData({ chainId: 137n, verifyingContract: env.safeAddress }, m),
      wrongVerifier: buildSafeTypedData({ chainId: 31337n, verifyingContract: env.tokenAddress }, m),
      wrongPrimaryType: buildSafeTypedData(td.domain, m, { types: { SafeTransaction: (td.types as any).SafeTx }, primaryType: "SafeTransaction" }),
    };
    const out: Record<string, unknown> = {};
    for (const [k, bad] of Object.entries(wrongs)) {
      const sig = await signTypedDataWith(w, bad);
      expect(recoverSigner(bad, sig)).toBe(getAddress(w.address));
      const r = await safeAcceptsSignature(env.provider, env.safeAddress, m, sig);
      expect(r.accepted).toBe(false);
      expect(r.reason).toMatch(/GS026/);
      out[k] = r.reason;
    }
    ev("onchain_digest", digestOf(td)); ev("rejections", out);
  });

  T006.it("transfer needs exactly 3 signatures and moves exact amount", async (ev) => {
    const amount = 5_000_000n;
    const tx = await proposeErc20Transfer(env.safe, env.tokenAddress, recipient, amount);
    const d = decodeSafeTx(tx, env.safeAddress);
    expect(d.kind).toBe("erc20.transfer");
    expect(evaluatePolicy(d, policy())).toEqual([]);
    expect(verifyTransferIntent(d, { token: env.tokenAddress, to: recipient, amount })).toEqual([]);
    ev("decoded", d);

    const two = await signWith(env, tx, [0, 1]);
    await expect(env.safe.executeTransaction(two)).rejects.toThrow();
    const before = await env.token.balanceOf(recipient);
    const three = await signWith(env, tx, [1, 3, 4]);
    const r = await execute(env, three);
    expect(r.status).toBe(1);
    const after = await env.token.balanceOf(recipient);
    expect(after - before).toBe(amount);
    ev("tx_hash", r.hash); ev("delta", after - before);
  });

  T007.it("tampered recipient/amount cannot execute and is flagged", async (ev) => {
    const intent = { token: env.tokenAddress, to: recipient, amount: 3_000_000n };
    const legit = await proposeErc20Transfer(env.safe, env.tokenAddress, intent.to, intent.amount);
    const signed = await signWith(env, legit, [0, 1, 2]);
    const sigs = [...signed.signatures.values()];

    const cases: Record<string, [string, bigint]> = {
      tamperedRecipient: [attacker, intent.amount],
      tamperedAmount: [intent.to, intent.amount * 100n],
    };
    const attackerBefore = await env.token.balanceOf(attacker);
    const recBefore = await env.token.balanceOf(recipient);
    const out: Record<string, unknown> = {};
    for (const [k, [to, amt]] of Object.entries(cases)) {
      const forged = await proposeErc20Transfer(env.safe, env.tokenAddress, to, amt);
      sigs.forEach((s) => forged.addSignature(s));
      expect(await env.safe.getTransactionHash(forged)).not.toBe(await env.safe.getTransactionHash(legit));
      await expect(env.safe.executeTransaction(forged)).rejects.toThrow();
      const findings = verifyTransferIntent(decodeSafeTx(forged, env.safeAddress), intent);
      expect(findings.length).toBeGreaterThan(0);
      out[k] = findings.map((f) => f.rule);
    }
    expect(await env.token.balanceOf(attacker)).toBe(attackerBefore);
    expect(await env.token.balanceOf(recipient)).toBe(recBefore);
    ev("detected_by_intent_check", out);
    // control: the legit signed tx still executes
    expect((await execute(env, signed)).status).toBe(1);
  });
});

afterAll(() => {
  [T003, T004, T005, T006, T007].forEach((t) => t.finish());
});
void newLabWallet;
