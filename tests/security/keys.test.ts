import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HDNodeWallet, Mnemonic, Wallet, encryptKeystoreJson, getAddress } from "ethers";
import {
  KNOWN_PUBLIC_DEV_ADDRESSES, KeyPolicyError, MIN_SCRYPT_N, assertDeployerAcknowledged, assertKeyIsNotInsecure, assertPassphraseAcceptable,
  assertSafeKeyEnvironment, createLabKeystore, loadLabKeystore, readManifest,
} from "../../src/security/keys.js";
import { loadDotEnvSafely } from "../../src/security/envFile.js";
import { containsSecret, redactSecrets, registerSecret } from "../../src/security/secrets.js";
import { writeRecord } from "../../src/evidence/recorder.js";

const PASS = "Lab-Test#Passphrase-2026-xK9";
const FAST = 2 ** 10; // tests only
const tmp = () => mkdtempSync(join(tmpdir(), "lab-keys-"));
// PUBLIC test phrase of Anvil/Hardhat (keys are public knowledge); used ONLY to prove they are rejected
const PUBLIC_DEV_PHRASE = "test test test test test test test test test test test junk";

describe("K1 insecure keys are rejected", () => {
  it("hardcoded public-address list equals the derivation of the well-known dev accounts", () => {
    const m = Mnemonic.fromPhrase(PUBLIC_DEV_PHRASE);
    const derived = Array.from({ length: 10 }, (_, i) => HDNodeWallet.fromMnemonic(m, `m/44'/60'/0'/0/${i}`).address);
    expect([...KNOWN_PUBLIC_DEV_ADDRESSES]).toEqual(derived);
  });
  it("all ten well-known Anvil/Hardhat private keys are refused", () => {
    const m = Mnemonic.fromPhrase(PUBLIC_DEV_PHRASE);
    for (let i = 0; i < 10; i++) {
      expect(() => assertKeyIsNotInsecure(HDNodeWallet.fromMnemonic(m, `m/44'/60'/0'/0/${i}`).privateKey), `#${i}`).toThrow(/PUBLIC well-known/);
    }
  });
  it("zero, tiny, repeated-byte and low-entropy placeholder keys are refused; a random key passes", () => {
    for (const k of ["0x" + "00".repeat(32), "0x" + "00".repeat(31) + "01", "0x" + "11".repeat(32), "0x" + "ab".repeat(32), "0x" + "0123456789abcdef".repeat(4), "0x12"]) {
      expect(() => assertKeyIsNotInsecure(k), k.slice(0, 12)).toThrow(KeyPolicyError);
    }
    expect(() => assertKeyIsNotInsecure(Wallet.createRandom().privateKey)).not.toThrow();
  });
});

describe("K2 passphrase policy", () => {
  it("rejects missing, short, placeholder, low-variety and key-like passphrases", () => {
    for (const p of [undefined, "", "short1!", "changeme-changeme-123!", "password-password-password", "aaaaaaaaaaaaaaaaaaaaaaaa", "0x" + "ab12".repeat(16), "example-passphrase-1234!"]) {
      expect(() => assertPassphraseAcceptable(p as never), String(p)).toThrow(KeyPolicyError);
    }
    expect(() => assertPassphraseAcceptable(PASS)).not.toThrow();
  });
});

describe("K3 environment is fail-closed on raw keys and production variables", () => {
  it("aborts when raw key material or production-looking variables exist", () => {
    for (const env of [
      { PRIVATE_KEY: "0x" + "ab12".repeat(16) }, { LAB_FUNDER_PRIVATE_KEY: "x" }, { DEPLOYER_PRIVATE_KEY: "y" }, { MNEMONIC: "z" },
      { SEED_PHRASE: "z" }, { PROD_RPC_URL: "https://x" }, { MAINNET_PRIVATE_KEY: "1" }, { POLYGON_MAINNET_RPC: "https://x" },
      { SOME_API_KEY: "0x" + "cd34".repeat(16) },
    ]) {
      expect(() => assertSafeKeyEnvironment(env), JSON.stringify(Object.keys(env))).toThrow(KeyPolicyError);
    }
  });
  it("passes on a clean environment, ignoring empty values", () => {
    expect(() => assertSafeKeyEnvironment({ LAB_CHAIN_ID: "80002", LAB_RPC_URL: "https://x.example", PRIVATE_KEY: "" })).not.toThrow();
  });
});

describe("K4 .env files may not hold secrets", () => {
  it("refuses a .env with a passphrase or raw key and leaves the environment untouched", () => {
    const d = tmp();
    for (const body of ["LAB_KEYSTORE_PASSPHRASE=whatever-long-1234!\n", "PRIVATE_KEY=0xabc\n", "MNEMONIC=a b c\n", "DEPLOYER_PASSWORD=x\n"]) {
      writeFileSync(join(d, ".env"), `LAB_CHAIN_ID=80002\n${body}`);
      const env: Record<string, string | undefined> = {};
      expect(() => loadDotEnvSafely(join(d, ".env"), env)).toThrow(KeyPolicyError);
      expect(env).toEqual({});
    }
    rmSync(d, { recursive: true });
  });
  it("loads harmless variables; existing environment values win", () => {
    const d = tmp();
    writeFileSync(join(d, ".env"), "LAB_CHAIN_ID=80002\nLAB_RPC_URL=https://a.example\n");
    const env: Record<string, string | undefined> = { LAB_RPC_URL: "https://override.example" };
    expect(loadDotEnvSafely(join(d, ".env"), env)).toEqual(["LAB_CHAIN_ID"]);
    expect(env.LAB_RPC_URL).toBe("https://override.example");
    expect(loadDotEnvSafely(join(d, "missing.env"), {})).toEqual([]);
    rmSync(d, { recursive: true });
  });
});

describe("K5 encrypted keystore", () => {
  it("creates 1 deployer + 5 owners, encrypted at rest, addresses only in the manifest, never overwrites", async () => {
    const dir = tmp();
    const m = await createLabKeystore({ dir, network: 80002, passphrase: PASS, scryptN: FAST });
    expect(m.owners).toHaveLength(5);
    expect(new Set([m.deployer, ...m.owners]).size).toBe(6);
    const keys = await loadLabKeystore({ dir, network: 80002, passphrase: PASS, allowWeakKdf: true });
    // no file contains any plaintext private key, passphrase or mnemonic words
    for (const f of readdirSync(dir)) {
      const text = readFileSync(join(dir, f), "utf8").toLowerCase();
      for (const w of [keys.deployer, ...keys.owners]) expect(text.includes(w.privateKey.slice(2).toLowerCase()), f).toBe(false);
      expect(text.includes(PASS.toLowerCase()), f).toBe(false);
    }
    expect(JSON.stringify(readManifest(dir, 80002))).not.toMatch(/privateKey|ciphertext/);
    await expect(createLabKeystore({ dir, network: 80002, passphrase: PASS, scryptN: FAST })).rejects.toThrow(/refusing to overwrite/);
    // every key file carries the testnet-only marker
    for (let i = 1; i <= 5; i++) expect(JSON.parse(readFileSync(join(dir, `owner-${i}.json`), "utf8"))["x-lab"]).toMatchObject({ purpose: "testnet-only", role: "owner", index: i, network: 80002 });
    rmSync(dir, { recursive: true });
  });

  it("refuses weak KDF unless explicitly allowed; refuses a wrong passphrase without leaking anything", async () => {
    const dir = tmp();
    await createLabKeystore({ dir, network: 80002, passphrase: PASS, scryptN: FAST });
    await expect(loadLabKeystore({ dir, network: 80002, passphrase: PASS })).rejects.toThrow(/below the minimum/);
    const wrong = "Another-Passphrase#2026-zQ7";
    const err = (await loadLabKeystore({ dir, network: 80002, passphrase: wrong, allowWeakKdf: true }).catch((e) => e)) as Error;
    expect(err).toBeInstanceOf(KeyPolicyError);
    expect(err.message).toMatch(/could not decrypt/);
    expect(err.message).not.toContain(wrong);
    rmSync(dir, { recursive: true });
  });

  it("rejects imported keys (no lab marker), wrong network, swapped roles and tampered manifest", async () => {
    const dir = tmp();
    const m = await createLabKeystore({ dir, network: 80002, passphrase: PASS, scryptN: FAST });
    const load = (d = dir, net = 80002) => loadLabKeystore({ dir: d, network: net, passphrase: PASS, allowWeakKdf: true });
    await expect(load(dir, 31337)).rejects.toThrow(/network/);

    // swap owner-1 and owner-2 files: markers no longer match their slot
    const f1 = join(dir, "owner-1.json"), f2 = join(dir, "owner-2.json");
    const a = readFileSync(f1, "utf8"), b = readFileSync(f2, "utf8");
    writeFileSync(f1, b); writeFileSync(f2, a);
    await expect(load()).rejects.toThrow(/marker says/);
    writeFileSync(f1, a); writeFileSync(f2, b);
    await expect(load()).resolves.toBeDefined();

    // an imported key re-encrypted WITHOUT the lab marker is refused
    const imported = Wallet.createRandom();
    writeFileSync(f1, await encryptKeystoreJson({ address: imported.address, privateKey: imported.privateKey }, PASS, { scrypt: { N: FAST } }));
    await expect(load()).rejects.toThrow(/not generated by the lab keygen/);
    writeFileSync(f1, a);

    // tampered marker (network) and tampered manifest address
    const j = JSON.parse(a); j["x-lab"].network = 137; writeFileSync(f1, JSON.stringify(j));
    await expect(load()).rejects.toThrow(/generated for network 137/);
    writeFileSync(f1, a);
    const mf = join(dir, "manifest.json");
    writeFileSync(mf, JSON.stringify({ ...m, owners: [m.owners[1], ...m.owners.slice(1)] }));
    await expect(load()).rejects.toThrow(/differs from manifest/);
    rmSync(dir, { recursive: true });
  });

  it("DEFAULT strength: ethers' default scrypt N equals MIN_SCRYPT_N and a default-strength key loads without the weak-KDF flag", async () => {
    const dir = tmp();
    const w = Wallet.createRandom();
    const json = JSON.parse(await encryptKeystoreJson({ address: w.address, privateKey: w.privateKey }, PASS));
    expect(Number(json.Crypto.kdfparams.n)).toBe(MIN_SCRYPT_N);
    expect(MIN_SCRYPT_N).toBe(131072);
    // a default-strength lab keystore is accepted WITHOUT allowWeakKdf (guards against reading the KDF params from the wrong field)
    const m = await createLabKeystore({ dir, network: 80002, passphrase: PASS });
    const keys = await loadLabKeystore({ dir, network: 80002, passphrase: PASS });
    expect(getAddress(keys.deployer.address)).toBe(m.deployer);
    rmSync(dir, { recursive: true });
  }, 180_000);
});

describe("K6 deployer acknowledgement", () => {
  const dep = getAddress("0x00000000000000000000000000000000000000aa");
  it("requires the operator to state the funded deployer address", () => {
    expect(() => assertDeployerAcknowledged(dep, {})).toThrow(/not set/);
    expect(() => assertDeployerAcknowledged(dep, { LAB_DEPLOYER_ADDRESS_ACK: "nope" })).toThrow(/not a valid address/);
    expect(() => assertDeployerAcknowledged(dep, { LAB_DEPLOYER_ADDRESS_ACK: getAddress("0x00000000000000000000000000000000000000bb") })).toThrow(/does not match/);
    expect(() => assertDeployerAcknowledged(dep, { LAB_DEPLOYER_ADDRESS_ACK: dep.toLowerCase() })).not.toThrow();
  });
});

describe("K7 secrets never reach logs or evidence", () => {
  it("registered passphrases and keys are redacted case-insensitively, URLs keep only the host", () => {
    const pass = "MixedCase-Passphrase#2026-Qw9";
    registerSecret(pass);
    const key = Wallet.createRandom().privateKey;
    registerSecret(key);
    const out = redactSecrets(`failed with ${pass} and ${pass.toUpperCase()} and ${key} at https://rpc.example.org/v2/APIKEY123`);
    expect(containsSecret(out)).toBe(false);
    expect(out).not.toMatch(/APIKEY123|MixedCase|0x[0-9a-f]{64}/i);
    expect(out).toContain("rpc.example.org");
  });
  it("the evidence writer refuses a record containing a registered secret", () => {
    const key = Wallet.createRandom().privateKey;
    registerSecret(key);
    expect(() => writeRecord({ test_id: "TEST-SECRET-PROBE", leak: key }, "TEST-SECRET-PROBE")).toThrow(/registered lab secret/);
    expect(existsSync(new URL("../../evidence/test-results/TEST-SECRET-PROBE.json", import.meta.url))).toBe(false);
  });
});
