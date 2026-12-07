/**
 * Owner persistence and recovery.
 *  - unit: evaluateRecovery never returns PASS for an incomplete/incorrect recovery
 *  - end-to-end across SEPARATE PROCESSES against a local anvil that reports chain 80002 (no real network, no real funds):
 *      keygen -> create Safe -> (restart) recover owners -> all 10 three-of-five subsets sign -> optional execute
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { Contract, getAddress } from "ethers";
import { evaluateRecovery, subsetsOf, type RecoveryInput } from "../../src/safe/ownerRecovery.js";
import { loadLabKeystore, readManifest } from "../../src/security/keys.js";
import { createGuardedProvider, loadLabConfig } from "../../src/security/networkGuard.js";
import { loadSafeFixture } from "../../src/safe/localInfra.js";
import { createLabOwners, deployLabSafe } from "../../src/safe/labSafe.js";
import { newLabWallet } from "../../src/safe/labSafe.js";
import { REPO_ROOT } from "../../scripts/lib/runtime.js";

const A = (n: number) => getAddress("0x" + n.toString(16).padStart(40, "0"));
const owners5 = [1, 2, 3, 4, 5].map((n) => A(0x100 + n));
const ok10: RecoveryInput["signingChecks"] = subsetsOf(5, 3).map((s) => ({ subset: s, offchainOk: true, onchainOk: true }));
const full = (): RecoveryInput => ({ manifestOwners: owners5, recovered: [...owners5], onchainOwners: [...owners5], signingChecks: ok10, onchainThreshold: 3, nonceBefore: 0, nonceAfter: 0, executed: false });

describe("O1 evaluateRecovery: PASS only when EVERYTHING checks out", () => {
  it("has exactly 10 three-of-five subsets", () => expect(subsetsOf(5, 3)).toHaveLength(10));
  it("complete and consistent => PASS", () => expect(evaluateRecovery(full())).toEqual({ status: "PASS", reasons: [] }));
  it("a missing/unrecoverable owner is FAIL", () => {
    const i = full(); i.recovered[2] = null;
    expect(evaluateRecovery(i).status).toBe("FAIL");
    expect(evaluateRecovery({ ...full(), recovered: owners5.slice(0, 4) }).status).toBe("FAIL");
  });
  it("any address mismatch (manifest or on-chain) or duplicate is FAIL", () => {
    expect(evaluateRecovery({ ...full(), recovered: [A(0x999), ...owners5.slice(1)] }).status).toBe("FAIL");
    expect(evaluateRecovery({ ...full(), onchainOwners: [A(0x999), ...owners5.slice(1)] }).status).toBe("FAIL");
    expect(evaluateRecovery({ ...full(), recovered: [owners5[0], owners5[0], ...owners5.slice(2)], manifestOwners: [owners5[0], owners5[0], ...owners5.slice(2)] }).status).toBe("FAIL");
  });
  it("a failing signing subset (off-chain or on-chain) is FAIL", () => {
    for (const bad of [{ offchainOk: false, onchainOk: true }, { offchainOk: true, onchainOk: false }]) {
      const i = full(); i.signingChecks = [{ ...ok10![0], ...bad }, ...ok10!.slice(1)];
      expect(evaluateRecovery(i).status).toBe("FAIL");
    }
  });
  it("an INCOMPLETE recovery is NOT TESTED, never PASS (no Safe, no signing, or too few subsets)", () => {
    expect(evaluateRecovery({ ...full(), onchainOwners: undefined, signingChecks: undefined }).status).toBe("NOT TESTED");
    expect(evaluateRecovery({ ...full(), signingChecks: [] }).status).toBe("NOT TESTED");
    expect(evaluateRecovery({ ...full(), signingChecks: ok10!.slice(0, 9) }).status).toBe("NOT TESTED");
  });
  it("removing ANY single ingredient from a passing input never yields PASS (mutation sweep)", () => {
    const mutations: ((i: RecoveryInput) => RecoveryInput)[] = [
      (i) => ({ ...i, onchainOwners: undefined }), (i) => ({ ...i, signingChecks: undefined }), (i) => ({ ...i, signingChecks: i.signingChecks!.slice(1) }),
      (i) => ({ ...i, recovered: i.recovered.slice(1) }), (i) => ({ ...i, manifestOwners: i.manifestOwners.slice(1) }),
      (i) => ({ ...i, recovered: i.recovered.map((a, n) => (n === 4 ? null : a)) }),
      (i) => ({ ...i, onchainThreshold: undefined }), (i) => ({ ...i, onchainThreshold: 2 }), (i) => ({ ...i, nonceBefore: undefined }), (i) => ({ ...i, nonceAfter: 1 }),
    ];
    for (const m of mutations) expect(evaluateRecovery(m(full())).status).not.toBe("PASS");
  });
});

/* ---------------------------------------------------------------- cross-process end-to-end */
const PORT = 18821;
const URL_ = `http://127.0.0.1:${PORT}`;
const PASS = "Recovery-E2E#Passphrase-2026-nD6";
const KDIR_REL = `.lab-keys/test-recovery-${process.pid}`;
const KDIR = join(REPO_ROOT, KDIR_REL);
let anvil: ChildProcess;
let evid: string;
let safeAddress: string;
let allKeys: string[] = [];

const rpc = async (method: string, params: unknown[] = []) =>
  (await (await fetch(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json()) as { result?: any };

const baseEnv = (extra: Record<string, string> = {}) => {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    // Drop the injected Git config tuple as a unit; a partial tuple can make
    // git check-ignore fail inside the credential-stripped child process.
    if (v !== undefined && !/KEY|SECRET|MNEMONIC|SEED|PASSPHRASE|^LAB_|^GIT_CONFIG_/i.test(k)) env[k] = v;
  }
  return { ...env, ...extra };
};
const lab = (m?: ReturnType<typeof readManifest>) => baseEnv({
  LAB_CHAIN_ID: "80002", LAB_RPC_URL: URL_, LAB_KEYSTORE_DIR: KDIR, LAB_EVIDENCE_DIR: evid, LAB_KEYSTORE_PASSPHRASE: PASS,
  ...(m ? { LAB_DEPLOYER_ADDRESS_ACK: m.deployer } : {}),
});
const run = (script: string, args: string[], env: Record<string, string>) =>
  spawnSync(process.execPath, ["--import", "tsx", script, ...args], { cwd: REPO_ROOT, env, encoding: "utf8", timeout: 240_000 });
const reportsFor = () => readdirSync(join(evid, "reports")).filter((f) => f.startsWith("owners-recovery-")).sort().map((f) => JSON.parse(readFileSync(join(evid, "reports", f), "utf8")));
const lastReport = () => reportsFor().at(-1);

beforeAll(async () => {
  evid = mkdtempSync(join(tmpdir(), "lab-evid-"));
  const bin = join(homedir(), ".foundry", "bin", process.platform === "win32" ? "anvil.exe" : "anvil");
  anvil = spawn(bin, ["--port", String(PORT), "--chain-id", "80002", "--silent"], { stdio: "ignore" });
  for (let i = 0; i < 60; i++) { try { if ((await rpc("eth_chainId")).result) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 200)); }
  for (const c of Object.values(loadSafeFixture().contracts)) await rpc("anvil_setCode", [c.address, c.code]);
}, 60_000);
afterAll(() => { anvil?.kill(); rmSync(KDIR, { recursive: true, force: true }); rmSync(evid, { recursive: true, force: true }); });

describe("O2 owners survive a process restart (3-of-5 still signs)", () => {
  it("process 1: keygen; process 2: create the Safe with the persisted owners", async () => {
    const g = run("scripts/keygen.ts", ["--network", "80002", "--dir", KDIR_REL], lab());
    expect(g.status, g.stderr).toBe(0);
    const m = readManifest(KDIR, 80002);
    expect(existsSync(join(KDIR, "owner-5.json"))).toBe(true);
    await rpc("anvil_setBalance", [m.deployer, "0x" + (10n ** 19n).toString(16)]);
    const s = run("scripts/create-test-safe.ts", [], lab(m));
    expect(s.status, s.stderr + s.stdout).toBe(0);
    const rec = JSON.parse(readFileSync(join(evid, "transactions", "safe-80002.json"), "utf8"));
    safeAddress = rec.safe;
    // the evidence names the owners by PUBLIC address only and they equal the manifest
    expect(rec.owners.map(getAddress).sort()).toEqual(m.owners.map(getAddress).sort());
    expect(rec.threshold).toBe(3);
    expect(JSON.stringify(rec)).not.toMatch(/privateKey|ciphertext|mnemonic/i);
    // collect every key to prove none leaks anywhere (one extra decryption)
    const keys = await loadLabKeystore({ dir: KDIR, network: 80002, passphrase: PASS });
    allKeys = [keys.deployer, ...keys.owners].map((w) => w.privateKey.slice(2).toLowerCase());
  }, 300_000);

  it("process 3 (fresh): recovers all 5 owners, all 10 three-of-five subsets sign off-chain and on-chain => PASS, no tx sent", () => {
    const m = readManifest(KDIR, 80002);
    const r = run("scripts/owners-recovery-check.ts", [], { ...lab(m), LAB_SAFE_ADDRESS: safeAddress });
    expect(r.status, r.stderr + r.stdout).toBe(0);
    const rec = lastReport();
    expect(rec.status).toBe("PASS");
    expect(rec.subsets_checked).toBe(10);
    expect(rec.subsets_ok).toBe(10);
    expect(rec.transactions_sent).toBe(0);
    expect(rec.recovered_owner_addresses.map(getAddress)).toEqual(m.owners.map(getAddress));
    expect(rec.onchain_owner_addresses.map(getAddress).sort()).toEqual(m.owners.map(getAddress).sort());
    const all = r.stdout + r.stderr + JSON.stringify(rec);
    expect(all).not.toContain(PASS);
    for (const k of allKeys) expect(all.toLowerCase()).not.toContain(k);
  }, 300_000);

  it("process 4 (fresh, --execute on the LOCAL chain): a recovered 3-of-5 set executes and the Safe nonce advances by one", async () => {
    const m = readManifest(KDIR, 80002);
    const nonceOf = async () => BigInt((await rpc("eth_call", [{ to: safeAddress, data: new Contract(safeAddress, ["function nonce() view returns (uint256)"]).interface.encodeFunctionData("nonce") }, "latest"])).result);
    const before = await nonceOf();
    const r = run("scripts/owners-recovery-check.ts", ["--execute"], { ...lab(m), LAB_SAFE_ADDRESS: safeAddress });
    expect(r.status, r.stderr + r.stdout).toBe(0);
    const rec = lastReport();
    expect(rec.status).toBe("PASS");
    expect(rec.transactions_sent).toBe(1);
    expect(rec.executed_tx).toMatch(/^0x[0-9a-f]{64}$/);
    expect(await nonceOf()).toBe(before + 1n);
  }, 300_000);

  it("--execute is refused against a non-loopback RPC (before any network call)", () => {
    const m = readManifest(KDIR, 80002);
    const r = run("scripts/owners-recovery-check.ts", ["--execute"], { ...lab(m), LAB_RPC_URL: "https://polygon-amoy.drpc.org", LAB_SAFE_ADDRESS: safeAddress });
    expect(r.status).toBe(1);
    expect(lastReport().status).toBe("FAIL");
    expect(lastReport().transactions_sent).toBe(0);
    expect(lastReport().reasons.join()).toMatch(/loopback/);
  }, 120_000);
});

describe("O3 an incomplete or wrong recovery is NEVER recorded as PASS", () => {
  const check = (env: Record<string, string>) => run("scripts/owners-recovery-check.ts", [], env);

  it("no Safe address => NOT TESTED (exit 2)", () => {
    const m = readManifest(KDIR, 80002);
    const r = check(lab(m));
    expect(r.status).toBe(2);
    expect(lastReport().status).toBe("NOT TESTED");
  }, 300_000);

  it("wrong passphrase => FAIL, nothing recovered, passphrase not leaked", () => {
    const m = readManifest(KDIR, 80002);
    const wrong = "Wrong-Recovery#Passphrase-2026-kT2";
    const r = check({ ...lab(m), LAB_KEYSTORE_PASSPHRASE: wrong, LAB_SAFE_ADDRESS: safeAddress });
    expect(r.status).toBe(1);
    const rec = lastReport();
    expect(rec.status).toBe("FAIL");
    expect(rec.recovered_owner_addresses.every((a: unknown) => a === null)).toBe(true);
    expect(r.stdout + r.stderr + JSON.stringify(rec)).not.toContain(wrong);
  }, 300_000);

  it("a missing owner file => FAIL", () => {
    const m = readManifest(KDIR, 80002);
    const f = join(KDIR, "owner-4.json"), keep = readFileSync(f, "utf8");
    rmSync(f);
    try {
      const r = check({ ...lab(m), LAB_SAFE_ADDRESS: safeAddress });
      expect(r.status).toBe(1);
      expect(lastReport().status).toBe("FAIL");
      expect(lastReport().reasons.join()).toMatch(/missing|could not be recovered/);
    } finally { writeFileSync(f, keep); }
  }, 300_000);

  it("a corrupted owner keystore => FAIL", () => {
    const m = readManifest(KDIR, 80002);
    const f = join(KDIR, "owner-2.json"), keep = readFileSync(f, "utf8");
    const j = JSON.parse(keep); j.Crypto.ciphertext = (j.Crypto.ciphertext[0] === "a" ? "b" : "a") + j.Crypto.ciphertext.slice(1);
    writeFileSync(f, JSON.stringify(j));
    try {
      const r = check({ ...lab(m), LAB_SAFE_ADDRESS: safeAddress });
      expect(r.status).toBe(1);
      expect(lastReport().status).toBe("FAIL");
    } finally { writeFileSync(f, keep); }
  }, 300_000);

  it("keys recover fine but the Safe belongs to OTHER owners => FAIL (never PASS)", async () => {
    const m = readManifest(KDIR, 80002);
    const provider = (await createGuardedProvider(loadLabConfig({ LAB_CHAIN_ID: "80002", LAB_RPC_URL: URL_ }))) as never;
    const deployer = newLabWallet().connect(provider) as never as import("ethers").Wallet;
    await rpc("anvil_setBalance", [deployer.address, "0x" + (10n ** 19n).toString(16)]);
    const other = await deployLabSafe(provider, deployer, { owners: createLabOwners().map((o) => o.address), threshold: 3, saltNonce: String(Date.now()) });
    const r = check({ ...lab(m), LAB_SAFE_ADDRESS: await other.safe.getAddress() });
    expect(r.status).toBe(1);
    const rec = lastReport();
    expect(rec.status).toBe("FAIL");
    expect(rec.reasons.join()).toMatch(/differ from the owners stored in the Safe/);
  }, 300_000);

  it("the pristine keystore still recovers afterwards (the previous failures changed nothing)", () => {
    const m = readManifest(KDIR, 80002);
    const r = check({ ...lab(m), LAB_SAFE_ADDRESS: safeAddress });
    expect(r.status, r.stderr + r.stdout).toBe(0);
    expect(lastReport().status).toBe("PASS");
  }, 300_000);
});
