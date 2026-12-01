/**
 * Independent review of the Safe recovery check (Phase 3.5): the 10 three-of-five combinations, owners, THRESHOLD and NONCE,
 * and absence of key material in the evidence. Read-only except the explicit local execution case.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { Interface, getAddress, type Wallet } from "ethers";
import { LocalProvider } from "../helpers/anvil.js";
import { installSafeInfra } from "../../src/safe/localInfra.js";
import { createLabOwners, deployLabSafe, fundLocal, newLabWallet, type LabOwner } from "../../src/safe/labSafe.js";
import { checkAllThreeOfFive, evaluateRecovery, subsetsOf } from "../../src/safe/ownerRecovery.js";

const provider = new LocalProvider();
let owners: LabOwner[];
let deployer: Wallet;
const wallets = () => owners.map((o) => o.wallet);

beforeAll(async () => {
  await installSafeInfra(provider);
  owners = createLabOwners();
  deployer = newLabWallet().connect(provider) as Wallet;
  await fundLocal(provider, deployer.address);
});

let salt = 0;
const safeWith = async (threshold: number, ownerSet = owners) =>
  (await deployLabSafe(provider, deployer, { owners: ownerSet.map((o) => o.address), threshold, saltNonce: `${Date.now()}${String(salt++).padStart(3, "0")}` })).safe;

const asInput = (r: Awaited<ReturnType<typeof checkAllThreeOfFive>>) => ({
  manifestOwners: owners.map((o) => o.address), recovered: owners.map((o) => getAddress(o.address)), onchainOwners: r.onchainOwners,
  onchainThreshold: (r as any).threshold, nonceBefore: (r as any).nonceBefore, nonceAfter: (r as any).nonceAfter, executed: Boolean(r.executedHash),
  signingChecks: r.checks,
});

describe("P9 the 10 three-of-five combinations", () => {
  it("covers exactly C(5,3)=10 distinct subsets, each validated off-chain AND on-chain, for a correct Safe 3/5 (PASS)", async () => {
    const safe = await safeWith(3);
    const r = await checkAllThreeOfFive(provider, await safe.getAddress(), wallets(), { executor: deployer });
    expect(r.checks).toHaveLength(10);
    expect(new Set(r.checks.map((c) => c.subset.join())).size).toBe(10);
    expect(subsetsOf(5, 3).map((s) => s.join()).sort()).toEqual(r.checks.map((c) => c.subset.join()).sort());
    expect(r.checks.every((c) => c.offchainOk && c.onchainOk)).toBe(true);
    expect(r.threshold).toBe(3);
    expect(evaluateRecovery(asInput(r) as never).status).toBe("PASS");
  }, 120_000);
});

describe("P9 threshold must be EXACTLY 3", () => {
  it("a Safe with the right owners but threshold 2 is NOT recorded as PASS (3 signatures also satisfy a 2-of-5)", async () => {
    const safe = await safeWith(2);
    const r = await checkAllThreeOfFive(provider, await safe.getAddress(), wallets(), { executor: deployer });
    expect(r.checks.every((c) => c.offchainOk && c.onchainOk)).toBe(true); // the signatures themselves are valid...
    expect(evaluateRecovery(asInput(r) as never).status).toBe("FAIL");       // ...but this is not the 3/5 architecture
    expect(evaluateRecovery(asInput(r) as never).reasons.join()).toMatch(/threshold/i);
  }, 120_000);

  it("threshold 4 or 5: three signatures are insufficient => FAIL", async () => {
    for (const t of [4, 5]) {
      const safe = await safeWith(t);
      const r = await checkAllThreeOfFive(provider, await safe.getAddress(), wallets(), { executor: deployer });
      expect(r.checks.some((c) => !(c.offchainOk && c.onchainOk)), `threshold ${t}`).toBe(true);
      expect(evaluateRecovery(asInput(r) as never).status, `threshold ${t}`).toBe("FAIL");
    }
  }, 180_000);

  it("threshold 1 and threshold 3 with an extra (6th) owner are FAIL", async () => {
    const safe1 = await safeWith(1);
    const r1 = await checkAllThreeOfFive(provider, await safe1.getAddress(), wallets(), { executor: deployer });
    expect(evaluateRecovery(asInput(r1) as never).status).toBe("FAIL");
    const six = [...owners, ...createLabOwners(1)];
    const safe6 = await safeWith(3, six);
    const r6 = await checkAllThreeOfFive(provider, await safe6.getAddress(), wallets(), { executor: deployer });
    expect(evaluateRecovery(asInput(r6) as never).status).toBe("FAIL");
  }, 180_000);
});

describe("P9 nonce", () => {
  it("a view-only check leaves the Safe nonce unchanged and reports it; an executed check advances it by exactly one", async () => {
    const safe = await safeWith(3);
    const addr = await safe.getAddress();
    const view = await checkAllThreeOfFive(provider, addr, wallets(), { executor: deployer });
    expect((view as any).nonceBefore).toBe(0);
    expect((view as any).nonceAfter).toBe(0);
    const exec = await checkAllThreeOfFive(provider, addr, wallets(), { executor: deployer, executeOnLocal: true });
    expect((exec as any).nonceBefore).toBe(0);
    expect((exec as any).nonceAfter).toBe(1);
    expect(evaluateRecovery(asInput(exec) as never).status).toBe("PASS");
  }, 180_000);

  it("an inconsistent nonce (changed during a view-only check, or not advanced after an execution) is FAIL", async () => {
    const safe = await safeWith(3);
    const r = await checkAllThreeOfFive(provider, await safe.getAddress(), wallets(), { executor: deployer });
    const base = asInput(r) as any;
    expect(evaluateRecovery({ ...base, nonceBefore: 0, nonceAfter: 1, executed: false } as never).status).toBe("FAIL");
    expect(evaluateRecovery({ ...base, nonceBefore: 0, nonceAfter: 0, executed: true } as never).status).toBe("FAIL");
    expect(evaluateRecovery({ ...base, nonceBefore: 0, nonceAfter: 2, executed: true } as never).status).toBe("FAIL");
  }, 120_000);
});

describe("P9 no key material in what the check returns", () => {
  it("the result object contains addresses and booleans only (no private keys, no signatures)", async () => {
    const safe = await safeWith(3);
    const r = await checkAllThreeOfFive(provider, await safe.getAddress(), wallets(), { executor: deployer });
    const text = JSON.stringify(r);
    for (const o of owners) expect(text.toLowerCase()).not.toContain(o.wallet.privateKey.slice(2).toLowerCase());
    expect(text).not.toMatch(/"signature|"data":"0x[0-9a-f]{130}/i);
    void Interface;
  }, 120_000);
});
