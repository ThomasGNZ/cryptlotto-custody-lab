import { describe, expect, beforeAll, afterAll } from "vitest";
import { Interface, MaxUint256, Wallet, getAddress } from "ethers";
import { CusTest } from "../../src/evidence/recorder.js";
import { makeLabEnv, signWith, execute, type LabEnv } from "../helpers/labEnv.js";
import { deploy } from "../helpers/contracts.js";
import { connectLabSafe, newLabWallet } from "../../src/safe/labSafe.js";
import { loadSafeFixture } from "../../src/safe/localInfra.js";
import { decodeSafeTx, registerKnownMultiSend } from "../../src/decoder/decode.js";
import { evaluatePolicy, type Policy } from "../../src/security/txPolicy.js";

const ERC20 = new Interface(["function transfer(address,uint256)", "function approve(address,uint256)"]);
const r = (n: number) => getAddress("0x" + n.toString(16).padStart(40, "0"));
const R1 = r(0x1001), R2 = r(0x1002), R3 = r(0x1003);
const BAD = r(0xbad01);

let env: LabEnv;
beforeAll(async () => {
  const fx = loadSafeFixture();
  registerKnownMultiSend(fx.contracts.multiSend.address, fx.contracts.multiSendCallOnly.address);
  env = await makeLabEnv();
});

const base = {
  network: "Local anvil (EVM, chain 31337)", chain_id: 31337,
  limitations: ["Software lab wallets only: no hardware device involved", "Local anvil, not yet executed on Polygon Amoy"],
};
const mk = (id: string, description: string, objective: string, expected: string, procedure: string[]) =>
  new CusTest({ ...base, test_id: id, description, objective, preconditions: ["Fresh Safe 3/5 with funded LABX"], input_data: "see evidence", procedure, expected });

const T008 = mk("TEST-008", "Batch via Safe MultiSend / TestBatch", "Multiple recipients/amounts in one Safe tx; order preserved; atomicity and tamper behaviour",
  "Decoded inner calls == intent in order; failing op reverts the whole MultiSend; tampering rejected; independent TestBatch can partially fail while the Safe tx succeeds",
  ["Build 3-transfer batch (MultiSendCallOnly)", "Decode", "Execute with 3 sigs", "Failing batch", "Tampered batch", "TestBatch independent mode"]);
const T009 = mk("TEST-009", "Administrative operations", "addOwner/swapOwner/removeOwner/changeThreshold require quorum and are flagged by the decoder",
  "Each admin tx fails with 2 sigs, succeeds with 3 (or 4 after threshold 4); decoder flags high risk; default policy blocks",
  ["Create each admin tx", "Decode + policy", "2 sigs fail", "3 sigs pass", "Verify owners/threshold on-chain"]);
const T010 = mk("TEST-010", "CALL vs DELEGATECALL", "DELEGATECALL is detected as critical, blocked by policy; Safe itself allows it (control must be off-chain/guard)",
  "Decoder marks operation=1 critical; policy blocks; a DELEGATECALL really overwrites Safe storage slot 0 in a disposable Safe; CALL to the same target does not",
  ["Build CALL and DELEGATECALL txs to DelegateWriter", "Decode + policy", "Execute both on disposable Safe", "Read slot 0"]);
const T011 = mk("TEST-011", "Allowances", "approve via Safe is decoded, flagged (esp. unlimited), bounded by allowance and revocable",
  "Spender can pull up to allowance only; approve(0) revokes; unlimited approve flagged high",
  ["approve via Safe", "Spender transferFrom", "Over-allowance fails", "Revoke", "Unlimited approve decode"]);

describe("CUS-002 B: batch, admin, delegatecall, allowances", () => {
  T008.it("3-recipient MultiSendCallOnly batch: order preserved, executes atomically", async (ev) => {
    const intent: [string, bigint][] = [[R1, 1_000_000n], [R2, 2_000_000n], [R3, 3_000_000n]];
    const tx = await env.safe.createTransaction({
      transactions: intent.map(([to, a]) => ({ to: env.tokenAddress, value: "0", data: ERC20.encodeFunctionData("transfer", [to, a]) })),
      onlyCalls: true,
    });
    const d = decodeSafeTx(tx, env.safeAddress);
    expect(d.kind).toBe("multisend");
    expect(d.inner!.map((c) => [c.args.to, BigInt(c.args.amount)])).toEqual(intent);
    expect(d.inner!.every((c) => c.operation === 0)).toBe(true);
    ev("outer_operation_is_delegatecall_to_multisend", tx.data.operation === 1);
    ev("decoded_order", d.inner!.map((c) => c.args));
    const res = await execute(env, await signWith(env, tx, [0, 1, 2]));
    expect(res.status).toBe(1);
    expect([await env.token.balanceOf(R1), await env.token.balanceOf(R2), await env.token.balanceOf(R3)]).toEqual([1_000_000n, 2_000_000n, 3_000_000n]);
    ev("tx_hash", res.hash);
  });

  T008.it("failing inner op reverts the whole batch (all-or-nothing)", async (ev) => {
    const tx = await env.safe.createTransaction({
      transactions: [
        { to: env.tokenAddress, value: "0", data: ERC20.encodeFunctionData("transfer", [R1, 1_000_000n]) },
        { to: env.tokenAddress, value: "0", data: ERC20.encodeFunctionData("transfer", [R2, 10n ** 18n]) }, // exceeds balance
      ],
      onlyCalls: true,
    });
    const before = await env.token.balanceOf(R1);
    await expect(env.safe.executeTransaction(await signWith(env, tx, [0, 1, 2]))).rejects.toThrow();
    expect(await env.token.balanceOf(R1)).toBe(before);
    ev("first_transfer_rolled_back", true);
  });

  T008.it("tampered batch (reordered / swapped recipient) cannot reuse signatures", async (ev) => {
    const mkBatch = (list: [string, bigint][]) => env.safe.createTransaction({
      transactions: list.map(([to, a]) => ({ to: env.tokenAddress, value: "0", data: ERC20.encodeFunctionData("transfer", [to, a]) })),
      onlyCalls: true,
    });
    const legit = await mkBatch([[R1, 1n], [R2, 2n]]);
    const signed = await signWith(env, legit, [0, 1, 2]);
    for (const [name, list] of Object.entries({ reordered: [[R2, 2n], [R1, 1n]], swapped: [[R1, 1n], [BAD, 2n]] }) as [string, [string, bigint][]][]) {
      const forged = await mkBatch(list);
      [...signed.signatures.values()].forEach((s) => forged.addSignature(s));
      expect(await env.safe.getTransactionHash(forged)).not.toBe(await env.safe.getTransactionHash(legit));
      await expect(env.safe.executeTransaction(forged)).rejects.toThrow();
      ev(name, "rejected");
    }
    expect(await env.token.balanceOf(BAD)).toBe(0n);
  });

  T008.it("TestBatch independent mode: Safe tx succeeds although one op failed (visible only in events)", async (ev) => {
    const batch = await deploy(env.deployer, "TestBatch.sol", "TestBatch", [env.tokenAddress]);
    const batchAddr = await batch.getAddress();
    const bIface = new Interface(["function independentTransfers((bytes32 id,address to,uint256 amount)[] ops)"]);
    const ops = [
      { id: "0x" + Buffer.from("op-1").toString("hex").padEnd(64, "0"), to: R1, amount: 1_000_000n },
      { id: "0x" + Buffer.from("op-2").toString("hex").padEnd(64, "0"), to: R2, amount: 10n ** 18n }, // will fail inside
      { id: "0x" + Buffer.from("op-3").toString("hex").padEnd(64, "0"), to: R3, amount: 1_000_000n },
    ];
    const tx = await env.safe.createTransaction({
      transactions: [
        { to: env.tokenAddress, value: "0", data: ERC20.encodeFunctionData("approve", [batchAddr, 5_000_000n]) },
        { to: batchAddr, value: "0", data: bIface.encodeFunctionData("independentTransfers", [ops]) },
      ],
      onlyCalls: true,
    });
    const r1b = await env.token.balanceOf(R1), r2b = await env.token.balanceOf(R2), r3b = await env.token.balanceOf(R3);
    const res = await execute(env, await signWith(env, tx, [2, 3, 4]));
    expect(res.status).toBe(1); // Safe tx "succeeded"
    expect(await env.token.balanceOf(R1) - r1b).toBe(1_000_000n);
    expect(await env.token.balanceOf(R2) - r2b).toBe(0n); // failed op
    expect(await env.token.balanceOf(R3) - r3b).toBe(1_000_000n);
    ev("lesson", "success status of the Safe tx does not imply every batched op succeeded in independent mode");
  });

  T009.it("owner/threshold admin ops need quorum, are flagged, and change state", async (ev) => {
    const admin = await makeLabEnv();
    const n1 = newLabWallet(), n2 = newLabWallet();
    const open = async () => connectLabSafe(admin.provider, admin.safeAddress, admin.owners[0].wallet);
    const run = async (name: string, mk: (s: any) => Promise<any>, sigIdx: number[], kind: string) => {
      const s = await open();
      const tx = await mk(s);
      const d = decodeSafeTx(tx, admin.safeAddress);
      expect(d.kind).toBe(kind);
      expect(["high", "critical"]).toContain(d.risk);
      const pol: Policy = { tokens: [], recipients: [], maxAmount: 0n, allowDelegateCall: false, allowAdmin: false, allowApprovals: false };
      expect(evaluatePolicy(d, pol).some((f) => f.rule === "no-admin")).toBe(true);
      await expect(s.executeTransaction(await signWith({ ...admin, safe: s }, tx, [0, 1]))).rejects.toThrow(); // 2 sigs
      const res = await execute({ ...admin, safe: s }, await signWith({ ...admin, safe: s }, tx, sigIdx));
      expect(res.status).toBe(1);
      ev(name, { tx: res.hash, risk: d.risk });
    };
    await run("addOwner", (s) => s.createAddOwnerTx({ ownerAddress: n1.address, threshold: 3 }), [0, 1, 2], "safe.addOwner");
    let s = await open();
    expect(await s.getOwners()).toHaveLength(6);
    await run("swapOwner", (s) => s.createSwapOwnerTx({ oldOwnerAddress: n1.address, newOwnerAddress: n2.address }), [0, 1, 2], "safe.swapOwner");
    s = await open();
    expect((await s.getOwners()).map(getAddress)).toContain(getAddress(n2.address));
    expect((await s.getOwners()).map(getAddress)).not.toContain(getAddress(n1.address));
    await run("removeOwner", (s) => s.createRemoveOwnerTx({ ownerAddress: n2.address, threshold: 3 }), [0, 1, 2], "safe.removeOwner");
    s = await open();
    expect(await s.getOwners()).toHaveLength(5);
    await run("changeThreshold_to_4", (s) => s.createChangeThresholdTx(4), [0, 1, 2], "safe.changeThreshold");
    s = await open();
    expect(await s.getThreshold()).toBe(4);
    // with threshold 4, three signatures must no longer suffice
    const t2 = await s.createTransaction({ transactions: [{ to: admin.tokenAddress, value: "0", data: ERC20.encodeFunctionData("transfer", [R1, 1n]) }] });
    await expect(s.executeTransaction(await signWith({ ...admin, safe: s }, t2, [0, 1, 2]))).rejects.toThrow();
    ev("threshold4_rejects_3_sigs", true);
    await run("changeThreshold_back_to_3", (s) => s.createChangeThresholdTx(3), [0, 1, 2, 3], "safe.changeThreshold");
    expect(await (await open()).getThreshold()).toBe(3);
  });

  T010.it("DELEGATECALL: decoded critical, blocked by policy, but executable by the Safe (slot 0 overwritten)", async (ev) => {
    const d = await makeLabEnv();
    const writer = await deploy(d.deployer, "DelegateWriter.sol", "DelegateWriter");
    const writerAddr = await writer.getAddress();
    const data = new Interface(["function overwriteSlot0(address)"]).encodeFunctionData("overwriteSlot0", [BAD]);
    const pol: Policy = { tokens: [d.tokenAddress], recipients: [R1], maxAmount: 1n, allowDelegateCall: false, allowAdmin: false, allowApprovals: false };

    const callTx = await d.safe.createTransaction({ transactions: [{ to: writerAddr, value: "0", data, operation: 0 }] });
    const delTx = await d.safe.createTransaction({ transactions: [{ to: writerAddr, value: "0", data, operation: 1 }] });
    const dc = decodeSafeTx(callTx, d.safeAddress), dd = decodeSafeTx(delTx, d.safeAddress);
    expect(dd.operation).toBe(1);
    expect(dd.risk).toBe("critical");
    expect(dd.flags).toContain("DELEGATECALL");
    expect(evaluatePolicy(dd, pol).some((f) => f.rule === "no-delegatecall")).toBe(true);
    expect(dc.operation).toBe(0);
    ev("policy_findings_delegatecall", evaluatePolicy(dd, pol));

    const slotBefore = await d.provider.getStorage(d.safeAddress, 0);
    await execute(d, await signWith(d, callTx, [0, 1, 2]));
    expect(await d.provider.getStorage(d.safeAddress, 0)).toBe(slotBefore); // CALL cannot touch Safe storage
    // the CALL consumed a nonce, so build the DELEGATECALL tx afresh
    const delTx2 = await d.safe.createTransaction({ transactions: [{ to: writerAddr, value: "0", data, operation: 1 }] });
    await execute(d, await signWith(d, delTx2, [0, 1, 2]));
    const slotAfter = await d.provider.getStorage(d.safeAddress, 0);
    expect(getAddress("0x" + slotAfter.slice(26))).toBe(BAD); // singleton pointer hijacked
    ev("slot0_before", slotBefore); ev("slot0_after", slotAfter);
    ev("lesson", "Safe does not block DELEGATECALL; prevention must come from off-chain policy and/or a guard (see TEST-012)");
  });

  T011.it("approve via Safe: bounded, spendable by spender only up to allowance, revocable; unlimited flagged", async (ev) => {
    const a = await makeLabEnv();
    const spender = newLabWallet().connect(a.provider) as Wallet;
    await a.provider.send("anvil_setBalance", [spender.address, "0x" + (10n ** 18n).toString(16)]);
    const approveTx = await a.safe.createTransaction({ transactions: [{ to: a.tokenAddress, value: "0", data: ERC20.encodeFunctionData("approve", [spender.address, 4_000_000n]) }] });
    const dec = decodeSafeTx(approveTx, a.safeAddress);
    expect(dec.kind).toBe("erc20.approve");
    expect(dec.args).toMatchObject({ spender: getAddress(spender.address), amount: "4000000" });
    expect((await execute(a, await signWith(a, approveTx, [0, 1, 2]))).status).toBe(1);
    expect(await a.token.allowance(a.safeAddress, spender.address)).toBe(4_000_000n);
    const tk = a.token.connect(spender);
    await (await tk.transferFrom(a.safeAddress, R1, 3_000_000n)).wait();
    await expect(tk.transferFrom.staticCall(a.safeAddress, R1, 1_000_001n)).rejects.toThrow(); // only 1_000_000 left
    expect(await a.token.allowance(a.safeAddress, spender.address)).toBe(1_000_000n);
    const revoke = await a.safe.createTransaction({ transactions: [{ to: a.tokenAddress, value: "0", data: ERC20.encodeFunctionData("approve", [spender.address, 0n]) }] });
    await execute(a, await signWith(a, revoke, [0, 1, 2]));
    await expect(tk.transferFrom.staticCall(a.safeAddress, R1, 1n)).rejects.toThrow();
    const unlimited = await a.safe.createTransaction({ transactions: [{ to: a.tokenAddress, value: "0", data: ERC20.encodeFunctionData("approve", [spender.address, MaxUint256]) }] });
    const du = decodeSafeTx(unlimited, a.safeAddress);
    expect(du.flags).toContain("UNLIMITED_ALLOWANCE");
    expect(du.risk).toBe("high");
    const pol: Policy = { tokens: [a.tokenAddress], recipients: [R1], maxAmount: 1n, allowDelegateCall: false, allowAdmin: false, allowApprovals: false };
    expect(evaluatePolicy(du, pol).some((f) => f.rule === "no-approve")).toBe(true);
    ev("unlimited_flagged", du.flags);
  });
});

afterAll(() => [T008, T009, T010, T011].forEach((t) => t.finish()));
