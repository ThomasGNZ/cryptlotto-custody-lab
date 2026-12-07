/**
 * End-to-end: keygen CLI + the chain-80002 key path of labRuntime, against a LOCAL anvil that reports chain 80002
 * (the guard allows 80002 on loopback). No real network, no real funds, no transactions.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { JsonRpcProvider, getAddress } from "ethers";
import { loadLabKeystore, readManifest } from "../../src/security/keys.js";
import { labRuntime, REPO_ROOT } from "../../scripts/lib/runtime.js";

const PORT = 18801;
const PASS = "Keygen-E2E#Passphrase-2026-pL3";
const DIR_REL = `.lab-keys/test-e2e-${process.pid}`;
const DIR = join(REPO_ROOT, DIR_REL);
let anvil: ChildProcess;

const cleanEnv = (extra: Record<string, string> = {}) => {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    // The host injects GIT_CONFIG_COUNT/KEY_n/VALUE_n as a group. Removing only
    // KEY_n leaves Git with a malformed config list, breaking check-ignore.
    if (v !== undefined && !/KEY|SECRET|MNEMONIC|SEED|PASSPHRASE|^LAB_|^GIT_CONFIG_/i.test(k)) env[k] = v;
  }
  return { ...env, ...extra };
};
const keygen = (args: string[], env: Record<string, string>) =>
  spawnSync(process.execPath, ["--import", "tsx", "scripts/keygen.ts", ...args], { cwd: REPO_ROOT, env, encoding: "utf8", timeout: 120_000 });

beforeAll(async () => {
  const bin = join(homedir(), ".foundry", "bin", process.platform === "win32" ? "anvil.exe" : "anvil");
  anvil = spawn(bin, ["--port", String(PORT), "--chain-id", "80002", "--silent"], { stdio: "ignore" });
  const p = new JsonRpcProvider(`http://127.0.0.1:${PORT}`, 80002, { staticNetwork: true });
  for (let i = 0; i < 50; i++) { try { await p.getBlockNumber(); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
  p.destroy();
}, 60_000);
afterAll(() => {
  anvil?.kill();
  rmSync(DIR, { recursive: true, force: true });
  rmSync(join(REPO_ROOT, ".lab-keys", "test-weak"), { recursive: true, force: true });
});

describe("keygen CLI", () => {
  it("refuses weak passphrases, raw-key environments, local chain, and non-ignored directories; creates nothing", () => {
    const weak = keygen(["--network", "80002", "--dir", ".lab-keys/test-weak"], cleanEnv({ LAB_KEYSTORE_PASSPHRASE: "changeme-changeme-123!" }));
    expect(weak.status).not.toBe(0);
    expect(weak.stderr).toMatch(/placeholder|passphrase/i);
    expect(existsSync(join(REPO_ROOT, ".lab-keys", "test-weak", "manifest.json"))).toBe(false);

    const raw = keygen(["--network", "80002", "--dir", ".lab-keys/test-weak"], cleanEnv({ LAB_KEYSTORE_PASSPHRASE: PASS, PRIVATE_KEY: "0x" + "ab12".repeat(16) }));
    expect(raw.status).not.toBe(0);
    expect(raw.stderr).toMatch(/raw key material/);

    const local = keygen(["--network", "31337"], cleanEnv({ LAB_KEYSTORE_PASSPHRASE: PASS }));
    expect(local.status).not.toBe(0);

    const notIgnored = keygen(["--network", "80002", "--dir", "docs/should-not-exist"], cleanEnv({ LAB_KEYSTORE_PASSPHRASE: PASS }));
    expect(notIgnored.status).not.toBe(0);
    expect(notIgnored.stderr).toMatch(/not git-ignored/);
    expect(existsSync(join(REPO_ROOT, "docs", "should-not-exist"))).toBe(false);
  }, 120_000);

  it("generates 1 deployer + 5 owners at default strength, prints addresses only, never a key or the passphrase", async () => {
    const r = keygen(["--network", "80002", "--dir", DIR_REL], cleanEnv({ LAB_KEYSTORE_PASSPHRASE: PASS }));
    expect(r.status).toBe(0);
    const out = r.stdout + r.stderr;
    expect(out).not.toContain(PASS);
    const manifest = readManifest(DIR, 80002);
    expect(out).toContain(manifest.deployer);
    const keys = await loadLabKeystore({ dir: DIR, network: 80002, passphrase: PASS }); // default strength, no weak flag
    for (const w of [keys.deployer, ...keys.owners]) expect(out.toLowerCase()).not.toContain(w.privateKey.slice(2).toLowerCase());
    expect(readdirSync(DIR).sort()).toEqual(["deployer.json", "manifest.json", "owner-1.json", "owner-2.json", "owner-3.json", "owner-4.json", "owner-5.json"]);
    // git must treat the whole directory as ignored
    expect(spawnSync("git", ["check-ignore", "-q", `${DIR_REL}/owner-1.json`], { cwd: REPO_ROOT }).status).toBe(0);
    // an existing keystore is never overwritten
    const again = keygen(["--network", "80002", "--dir", DIR_REL], cleanEnv({ LAB_KEYSTORE_PASSPHRASE: PASS }));
    expect(again.status).not.toBe(0);
    expect(again.stderr).toMatch(/refusing to overwrite/);
  }, 180_000);
});

describe("labRuntime on chain 80002 (local anvil reporting 80002)", () => {
  const saved = { ...process.env };
  const setEnv = (extra: Record<string, string | undefined>) => {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
    Object.assign(process.env, saved, { LAB_CHAIN_ID: "80002", LAB_RPC_URL: `http://127.0.0.1:${PORT}`, LAB_KEYSTORE_DIR: DIR, ...extra });
    for (const k of Object.keys(extra)) if (extra[k] === undefined) delete process.env[k];
  };
  afterAll(() => { for (const k of Object.keys(process.env)) delete process.env[k]; Object.assign(process.env, saved); });

  it("fails closed: no acknowledgement, wrong acknowledgement, raw-key env, non-ignored dir, wrong passphrase", async () => {
    const m = readManifest(DIR, 80002);
    setEnv({ LAB_KEYSTORE_PASSPHRASE: PASS });
    await expect(labRuntime()).rejects.toThrow(/LAB_DEPLOYER_ADDRESS_ACK is not set/);
    setEnv({ LAB_KEYSTORE_PASSPHRASE: PASS, LAB_DEPLOYER_ADDRESS_ACK: m.owners[0] });
    await expect(labRuntime()).rejects.toThrow(/does not match/);
    setEnv({ LAB_KEYSTORE_PASSPHRASE: PASS, LAB_DEPLOYER_ADDRESS_ACK: m.deployer, FUNDER_PRIVATE_KEY: "0x" + "ab12".repeat(16) });
    await expect(labRuntime()).rejects.toThrow(/raw key material/);
    setEnv({ LAB_KEYSTORE_PASSPHRASE: PASS, LAB_DEPLOYER_ADDRESS_ACK: m.deployer, LAB_KEYSTORE_DIR: join(REPO_ROOT, "docs", "not-ignored") });
    await expect(labRuntime()).rejects.toThrow(/not git-ignored/);
    const wrong = "Wrong-Passphrase#2026-vB5";
    setEnv({ LAB_KEYSTORE_PASSPHRASE: wrong, LAB_DEPLOYER_ADDRESS_ACK: m.deployer });
    const e = (await labRuntime().catch((x) => x)) as Error;
    expect(e.message).toMatch(/could not decrypt/);
    expect(e.message).not.toContain(wrong);
  }, 120_000);

  it("refuses a mainnet configuration before touching any key", async () => {
    setEnv({ LAB_CHAIN_ID: "137", LAB_KEYSTORE_PASSPHRASE: PASS });
    await expect(labRuntime()).rejects.toThrow(/BLOCKED/);
  });

  it("succeeds only with the right passphrase AND acknowledged address; returns the keystore keys on a verified chain 80002", async () => {
    const m = readManifest(DIR, 80002);
    setEnv({ LAB_KEYSTORE_PASSPHRASE: PASS, LAB_DEPLOYER_ADDRESS_ACK: m.deployer.toLowerCase() });
    const rt = await labRuntime();
    expect(getAddress(rt.deployer.address)).toBe(m.deployer);
    expect(rt.owners.map((o) => getAddress(o.address))).toEqual(m.owners);
    expect(rt.cfg.chainId).toBe(80002n);
    expect(BigInt(await rt.provider.send("eth_chainId", []))).toBe(80002n);
    // the runtime sent no transaction
    expect(await rt.provider.getTransactionCount(rt.deployer.address)).toBe(0);
  }, 120_000);
});
