import { describe, expect, afterAll } from "vitest";
import { Signature, getAddress, type Wallet } from "ethers";
import type { SafeTransaction } from "@safe-global/types-kit";
import { CusTest, recordNotRun } from "../../src/evidence/recorder.js";
import { LocalProvider } from "../helpers/anvil.js";
import { makeLabEnv, signWith, execute, type LabEnv } from "../helpers/labEnv.js";
import { connectLabSafe, newLabWallet, createLabOwners, deployLabSafe, fundLocal } from "../../src/safe/labSafe.js";
import { installSafeInfra } from "../../src/safe/localInfra.js";
import { createGuardedProvider, NetworkGuardError, loadLabConfig } from "../../src/security/networkGuard.js";
import { SAFE_TX_TYPES, mergeSignatures, proposeErc20Transfer, signAsOwner, validateSignatures, checkSignaturesOnChain } from "../../src/safe/proposal.js";
import { EthSafeSignature } from "@safe-global/protocol-kit";

const R1 = getAddress("0x0000000000000000000000000000000000001001");

const base = {
  network: "Local anvil (EVM, chain 31337)", chain_id: 31337,
  limitations: ["Software lab wallets only: no hardware device involved", "Local anvil, not yet executed on Polygon Amoy"],
};
const mk = (id: string, description: string, objective: string, expected: string, procedure: string[], extra: string[] = []) =>
  new CusTest({ ...base, limitations: [...base.limitations, ...extra], test_id: id, description, objective, preconditions: ["Fresh Safe 3/5 with funded LABX"], input_data: "see evidence", procedure, expected });

const T015a = mk("TEST-015a", "RPC unavailability (RPC subset of TEST-015)", "Behaviour when the RPC is down: no silent success, offline signing possible, execution resumes afterwards, guard never falls back to an unverified chain",
  "Connection to dead RPC fails closed; execution fails during outage with no state change; signatures made offline remain valid and execute after recovery",
  ["Guarded provider to dead port", "Collect signatures with pure ethers (no RPC)", "Execute during outage", "Restore and execute"],
  ["Only RPC-level outage simulated. Safe{Wallet} UI / Safe Transaction Service / signing-app unavailability are NOT tested (TEST-015 remains NOT TESTED)"]);
const T017 = mk("TEST-017", "Owner loss and quorum", "Quorum survives loss of 1-2 owners; recovery by swapOwner; loss of 3 owners makes funds unspendable",
  "4 or 3 remaining owners still reach quorum; lost owners replaced via 3 sigs and old keys lose power; with only 2 owners left nothing can execute",
  ["Lose owners 4", "Lose owners 3 and 4", "swapOwner x2", "New owners sign", "Separate Safe: lose 3 owners"]);
const T018a = mk("TEST-018a", "Owner independence (address/cryptographic level)", "5 distinct EOA owners; every 3-of-5 subset is a valid quorum and no owner is required",
  "Distinct addresses, none equals Safe/deployer/token, all EOAs; all 10 subsets validate on-chain and off-chain; 2 signers never suffice",
  ["Check distinctness and EOA-ness", "Sign with each of the 10 subsets", "Validate off-chain and on-chain", "Try each pair"],
  ["Organisational/physical independence of real key holders, devices and seed backups is NOT testable in software (TEST-018 remains NOT TESTED)"]);

class FlakyProvider extends LocalProvider {
  down = false;
  override async send(method: string, params: Array<unknown> | Record<string, unknown>) {
    if (this.down) throw new Error("connect ECONNREFUSED (simulated RPC outage)");
    return super.send(method, params);
  }
}

describe("CUS-002 D: resilience, owner loss, independence", () => {
  T015a.it("dead RPC is rejected by the guard (fail closed)", async (ev) => {
    const cfg = loadLabConfig({ LAB_CHAIN_ID: "31337", LAB_RPC_URL: "http://127.0.0.1:1" });
    await expect(createGuardedProvider(cfg)).rejects.toThrow();
    ev("dead_rpc", "createGuardedProvider rejected");
    // and a live RPC reporting the wrong chain is rejected as a NetworkGuardError
    expect(() => loadLabConfig({ LAB_CHAIN_ID: "137", LAB_RPC_URL: "http://127.0.0.1:18545" })).toThrow(NetworkGuardError);
  });

  T015a.it("offline signing + execution resumes after outage", async (ev) => {
    const e = await makeLabEnv();
    const flaky = new FlakyProvider();
    const safe = await connectLabSafe(flaky, e.safeAddress, e.owners[0].wallet);
    const tx: SafeTransaction = await proposeErc20Transfer(safe, e.tokenAddress, R1, 1_000_000n);
    flaky.down = true; // ---- outage begins
    // pure-ethers signing: uses only data already in hand (chainId, Safe address, tx fields)
    const d = tx.data;
    const sigs = await Promise.all([0, 1, 2].map(async (i) => {
      const s = await e.owners[i].wallet.signTypedData(
        { chainId: 31337n, verifyingContract: e.safeAddress }, SAFE_TX_TYPES as never,
        { to: d.to, value: d.value, data: d.data, operation: d.operation, safeTxGas: d.safeTxGas, baseGas: d.baseGas, gasPrice: d.gasPrice, gasToken: d.gasToken, refundReceiver: d.refundReceiver, nonce: d.nonce });
      return new EthSafeSignature(e.owners[i].address, s);
    }));
    sigs.forEach((s) => tx.addSignature(s));
    ev("signed_during_outage", sigs.length);
    const before = await e.token.balanceOf(R1).catch(() => null);
    await expect(safe.executeTransaction(tx)).rejects.toThrow();
    ev("execute_during_outage", "rejected");
    flaky.down = false; // ---- outage ends
    expect(before === null || before === 0n).toBe(true);
    expect(await e.token.balanceOf(R1)).toBe(0n); // nothing moved during outage
    const res = await safe.executeTransaction(tx);
    await e.provider.waitForTransaction(res.hash);
    expect(await e.token.balanceOf(R1)).toBe(1_000_000n);
    ev("executed_after_recovery", res.hash);
  });

  T017.it("loss of 1 and 2 owners keeps quorum; replacement by swapOwner", async (ev) => {
    const e = await makeLabEnv();
    // owners 3 and 4 are "lost": never sign again
    const t1 = await proposeErc20Transfer(e.safe, e.tokenAddress, R1, 1n);
    expect((await execute(e, await signWith(e, t1, [0, 1, 2]))).status).toBe(1);
    ev("quorum_with_3_remaining", true);
    const n1 = newLabWallet() as Wallet, n2 = newLabWallet() as Wallet;
    for (const [lost, repl] of [[3, n1], [4, n2]] as const) {
      const s = await connectLabSafe(e.provider, e.safeAddress, e.owners[0].wallet);
      const swap = await s.createSwapOwnerTx({ oldOwnerAddress: e.owners[lost].address, newOwnerAddress: repl.address });
      await execute({ ...e, safe: s }, await signWith({ ...e, safe: s }, swap, [0, 1, 2]));
    }
    const s = await connectLabSafe(e.provider, e.safeAddress, e.owners[0].wallet);
    const owners = (await s.getOwners()).map(getAddress);
    expect(owners).toHaveLength(5);
    expect(owners).toEqual(expect.arrayContaining([getAddress(n1.address), getAddress(n2.address)]));
    expect(owners).not.toContain(getAddress(e.owners[3].address));
    expect(owners).not.toContain(getAddress(e.owners[4].address));
    // new owners participate in a quorum; the replaced (lost) owner's old key no longer counts
    const t2 = await s.createTransaction({ transactions: [{ to: e.tokenAddress, value: "0", data: (await proposeErc20Transfer(s, e.tokenAddress, R1, 2n)).data.data }] });
    const sa = await signAsOwner(e.provider, e.safeAddress, e.owners[0].wallet, t2);
    const sb = await signAsOwner(e.provider, e.safeAddress, n1, t2);
    const sc = await signAsOwner(e.provider, e.safeAddress, n2, t2);
    expect((await execute({ ...e, safe: s }, mergeSignatures(sa, [sb, sc]))).status).toBe(1);
    ev("new_owners_signed_quorum", true);
    const t3 = await s.createTransaction({ transactions: [{ to: e.tokenAddress, value: "0", data: (await proposeErc20Transfer(s, e.tokenAddress, R1, 3n)).data.data }] });
    const x = await signAsOwner(e.provider, e.safeAddress, e.owners[0].wallet, t3);
    const y = await signAsOwner(e.provider, e.safeAddress, e.owners[1].wallet, t3);
    const lostSig = await signAsOwner(e.provider, e.safeAddress, e.owners[3].wallet.connect(e.provider) as Wallet, t3).catch((err) => err);
    expect(lostSig instanceof Error).toBe(true); // SDK refuses: no longer an owner
    ev("old_owner_cannot_sign", true);
    void x; void y;
  });

  T017.it("loss of 3 owners (2 remain): no quorum, funds unspendable inside Safe", async (ev) => {
    const e = await makeLabEnv();
    const t = await proposeErc20Transfer(e.safe, e.tokenAddress, R1, 1n);
    const two = await signWith(e, t, [0, 1]);
    const v = await validateSignatures(e.provider, e.safe, two);
    expect(v.ok).toBe(false);
    await expect(e.safe.executeTransaction(two)).rejects.toThrow();
    // the 2 survivors cannot even swap out the lost owners (an admin tx also needs 3)
    const swap = await e.safe.createSwapOwnerTx({ oldOwnerAddress: e.owners[2].address, newOwnerAddress: newLabWallet().address });
    await expect(e.safe.executeTransaction(await signWith(e, swap, [0, 1]))).rejects.toThrow();
    ev("lesson", "With <3 live owners there is no on-chain recovery; recovery must exist BEFORE loss (backups, spare owner policy)");
  });

  T018a.it("5 distinct EOA owners; all 10 subsets form a valid quorum; no pair does", async (ev) => {
    const e = await makeLabEnv();
    const addrs = e.owners.map((o) => getAddress(o.address));
    expect(new Set(addrs).size).toBe(5);
    expect(new Set(e.owners.map((o) => o.wallet.privateKey)).size).toBe(5);
    for (const a of addrs) {
      expect([getAddress(e.safeAddress), getAddress(e.deployer.address), getAddress(e.tokenAddress)]).not.toContain(a);
      expect(await e.provider.getCode(a)).toBe("0x"); // EOA
    }
    const tx = await proposeErc20Transfer(e.safe, e.tokenAddress, R1, 1n);
    let ok = 0, pairsRejected = 0;
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) {
      const pair = await signWith(e, tx, [i, j]);
      expect((await validateSignatures(e.provider, e.safe, pair)).ok).toBe(false);
      await expect(checkSignaturesOnChain(e.provider, e.safe, pair)).rejects.toThrow();
      pairsRejected++;
      for (let k = j + 1; k < 5; k++) {
        const trio = await signWith(e, await proposeErc20Transfer(e.safe, e.tokenAddress, R1, 1n), [i, j, k]);
        expect((await validateSignatures(e.provider, e.safe, trio)).problems).toEqual([]);
        await checkSignaturesOnChain(e.provider, e.safe, trio);
        ok++;
      }
    }
    expect(ok).toBe(10);
    expect(pairsRejected).toBe(10);
    ev("valid_subsets", ok); ev("rejected_pairs", pairsRejected);
  });
});

afterAll(() => {
  [T015a, T017, T018a].forEach((t) => t.finish());
  recordNotRun(
    { test_id: "TEST-015", description: "Service unavailability (Safe{Wallet}, Transaction Service, signing apps, RPC)", objective: "Operate when supporting services are unavailable", preconditions: ["Amoy Safe", "Safe{Wallet} access"], input_data: "n/a", procedure: ["See TEST-015a for the automated RPC subset"], expected: "Documented fallback for each service" },
    "NOT TESTED", "Only the RPC subset is automated (TEST-015a). Safe{Wallet}/Transaction Service/companion apps and hardware-app outages need the real services and devices.", ["Polygon Amoy Safe", "Safe{Wallet} access", "Hardware wallets (for signing-app outage)"],
  );
  recordNotRun(
    { test_id: "TEST-018", description: "Owner independence (people, devices, backups, jurisdictions)", objective: "Verify the five owners are organisationally and physically independent", preconditions: ["Real owners designated", "Hardware devices acquired"], input_data: "n/a", procedure: ["See TEST-018a for the automated address-level subset"], expected: "No shared device, seed, person, location or vendor dependency" },
    "NOT TESTED", "Software can only show address/key distinctness (TEST-018a). Independence of real custodians and devices requires Seguridad/Custodia review and physical hardware.", ["Security/Custody sign-off", "Physical devices", "Named owners"],
  );
});
void createLabOwners; void deployLabSafe; void fundLocal; void installSafeInfra; void Signature; void ({} as LabEnv);
