/**
 * Lab key management (TESTNET ONLY).
 *
 * Design: each lab key lives in its own scrypt-encrypted JSON keystore v3 file under a git-ignored directory.
 * The passphrase comes ONLY from the environment at run time (never CLI args, never files, never logged).
 * Decrypted keys exist only in this process's memory.
 *
 * What this protects against: keys leaking through git, backups, screen sharing, logs, reports, evidence files and
 * casual disk disclosure. What it does NOT protect against: malware or another user on the same machine reading
 * process memory / the environment, keyloggers, a weak passphrase, or loss of the machine. It is NOT an HSM and is
 * NOT suitable for production custody (that is what the hardware wallets under evaluation are for).
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Wallet, decryptKeystoreJson, encryptKeystoreJson, getAddress, isKeystoreJson } from "ethers";
import { registerSecret } from "./secrets.js";

export class KeyPolicyError extends Error {
  constructor(message: string) {
    super(`[KEY POLICY] ${message}`);
    this.name = "KeyPolicyError";
  }
}

export type KeyRole = "deployer" | "owner";
export const MIN_SCRYPT_N = 2 ** 17; // ethers default; ~OWASP-grade for keystore files
export const MIN_PASSPHRASE_LENGTH = 16;
export const OWNER_COUNT = 5;

/**
 * Public accounts #0-#9 of the well-known Anvil/Hardhat test mnemonic. Their private keys are published everywhere;
 * funds sent to them are stolen by bots within seconds on real networks. Addresses only: no key material in the repo.
 */
export const KNOWN_PUBLIC_DEV_ADDRESSES: readonly string[] = [
  "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266", "0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
  "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC", "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
  "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65", "0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc",
  "0x976EA74026E726554dB657fA54763abd0C3a0aa9", "0x14dC79964da2C08b23698B3D3cc7Ca32193d9955",
  "0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f", "0xa0Ee7A142d267C1f36714E4a8F75612F20a79720",
];

/** Rejects keys that are public, trivially small, or visibly low-entropy (examples, placeholders, patterns). */
export function assertKeyIsNotInsecure(privateKey: string): void {
  const hex = privateKey.replace(/^0x/i, "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new KeyPolicyError("not a 32-byte hex private key");
  if (BigInt("0x" + hex) < 2n ** 128n) throw new KeyPolicyError("private key is numerically tiny (placeholder/test value)");
  const distinctBytes = new Set(hex.match(/../g)).size;
  if (distinctBytes < 8) throw new KeyPolicyError(`private key has only ${distinctBytes} distinct bytes (pattern/placeholder)`);
  for (const period of [1, 2, 4, 8, 16]) {
    const block = hex.slice(0, period * 2);
    if (block.repeat(64 / (period * 2)) === hex) throw new KeyPolicyError(`private key is a block of ${period} byte(s) repeated (pattern/placeholder)`);
  }
  const addr = getAddress(new Wallet("0x" + hex).address);
  if (KNOWN_PUBLIC_DEV_ADDRESSES.includes(addr)) throw new KeyPolicyError("private key is a PUBLIC well-known development key");
}

/** A passphrase made ONLY of placeholder words/digits/punctuation ("changeme-changeme-123!", "example-passphrase-1"). Words may still appear inside a longer real passphrase. */
const PLACEHOLDER_PASSPHRASES = /^(?:(?:change.?me|password|passphrase|example|test(?:ing)?|secret|lab|your.?(?:pass|secret)|x{3,}|123456)[\W\d_]*)+$/i;

/** Heuristic only; length and character-class floor, plus placeholder and key-lookalike rejection. */
export function assertPassphraseAcceptable(pass: string | undefined): asserts pass is string {
  if (!pass) throw new KeyPolicyError("LAB_KEYSTORE_PASSPHRASE is not set (it must come from the environment, never from a file or CLI argument)");
  if (pass.length < MIN_PASSPHRASE_LENGTH) throw new KeyPolicyError(`passphrase shorter than ${MIN_PASSPHRASE_LENGTH} characters`);
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pass)).length;
  if (classes < 3 && pass.length < 24) throw new KeyPolicyError("passphrase needs 3+ character classes (or 24+ characters)");
  if (PLACEHOLDER_PASSPHRASES.test(pass)) throw new KeyPolicyError("passphrase looks like a placeholder/example");
  if (new Set(pass).size < 6) throw new KeyPolicyError("passphrase has too few distinct characters");
  if (/^(0x)?[0-9a-fA-F]{64}$/.test(pass)) throw new KeyPolicyError("passphrase looks like a private key");
}

/**
 * Fail-closed environment check. If ANY raw key material or production-looking key/RPC variable is present in the
 * process environment, lab key operations abort: it may be a production secret exported by another project.
 */
const RAW_KEY_VAR = /(PRIVATE_?KEY|MNEMONIC|SEED_?PHRASE|SECRET_?KEY|RECOVERY_?PHRASE|WALLET_?KEY|SIGNER_?KEY)/i;
const PROD_VAR = /(?=.*(PROD|MAINNET|LIVE))(?=.*(KEY|RPC|URL|SECRET|MNEMONIC|SEED|ENDPOINT))/i;
export function assertSafeKeyEnvironment(env: Record<string, string | undefined> = process.env): void {
  const raw = Object.keys(env).filter((k) => RAW_KEY_VAR.test(k) && env[k]);
  if (raw.length) {
    throw new KeyPolicyError(
      `raw key material found in environment variable(s): ${raw.join(", ")}. The lab only accepts encrypted keystores; ` +
        "unset them (they may be production secrets from another project).",
    );
  }
  const prod = Object.keys(env).filter((k) => PROD_VAR.test(k) && env[k]);
  if (prod.length) throw new KeyPolicyError(`production-looking variable(s) present: ${prod.join(", ")}. Lab runs require a clean environment.`);
  for (const [k, v] of Object.entries(env)) {
    if (v && /^(0x)?[0-9a-fA-F]{64}$/.test(v) && /KEY|SECRET|SEED|MNEMONIC/i.test(k)) {
      throw new KeyPolicyError(`environment variable ${k} holds a 32-byte hex value that looks like a private key`);
    }
  }
}

/** Metadata embedded in each keystore file (non-secret). A key without it was not generated by this tooling. */
interface LabMarker {
  purpose: "testnet-only";
  role: KeyRole;
  index: number;
  network: number;
  tool: "cryptlotto-custody-lab/keygen";
  createdAt: string;
}

export interface KeystoreManifest {
  network: number;
  createdAt: string;
  scrypt: { N: number };
  deployer: string;
  owners: string[];
  note: string;
}

const fileFor = (dir: string, role: KeyRole, index: number) => join(dir, role === "deployer" ? "deployer.json" : `owner-${index}.json`);

export interface CreateOptions {
  dir: string;
  network: number;
  passphrase: string | undefined;
  /** Tests only. Real runs always use MIN_SCRYPT_N. */
  scryptN?: number;
}

/**
 * Generates a NEW deployer key and OWNER_COUNT owner keys, encrypts them and writes them with exclusive-create
 * (never overwrites an existing key file). Returns addresses only.
 */
export async function createLabKeystore(o: CreateOptions): Promise<KeystoreManifest> {
  assertPassphraseAcceptable(o.passphrase);
  registerSecret(o.passphrase);
  const N = o.scryptN ?? MIN_SCRYPT_N;
  const dir = resolve(o.dir);
  if (existsSync(join(dir, "manifest.json"))) throw new KeyPolicyError(`${dir} already contains a keystore; refusing to overwrite`);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const createdAt = new Date().toISOString();
  const addresses: Record<string, string> = {};
  const jobs: { role: KeyRole; index: number }[] = [{ role: "deployer", index: 0 }, ...Array.from({ length: OWNER_COUNT }, (_, i) => ({ role: "owner" as const, index: i + 1 }))];
  for (const job of jobs) {
    const w = Wallet.createRandom();
    assertKeyIsNotInsecure(w.privateKey);
    registerSecret(w.privateKey);
    const json = JSON.parse(await encryptKeystoreJson({ address: w.address, privateKey: w.privateKey }, o.passphrase, { scrypt: { N } }));
    const marker: LabMarker = { purpose: "testnet-only", role: job.role, index: job.index, network: o.network, tool: "cryptlotto-custody-lab/keygen", createdAt };
    json["x-lab"] = marker;
    const file = fileFor(dir, job.role, job.index);
    writeFileSync(file, JSON.stringify(json, null, 2), { flag: "wx", mode: 0o600 });
    try { chmodSync(file, 0o600); } catch { /* Windows: POSIX modes are not enforced; rely on the user-profile ACL */ }
    addresses[`${job.role}-${job.index}`] = getAddress(w.address);
  }
  const manifest: KeystoreManifest = {
    network: o.network, createdAt, scrypt: { N },
    deployer: addresses["deployer-0"], owners: Array.from({ length: OWNER_COUNT }, (_, i) => addresses[`owner-${i + 1}`]),
    note: "Addresses only. Encrypted keystores sit beside this file. Testnet only; never reuse these keys anywhere else.",
  };
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2), { flag: "wx" });
  return manifest;
}

export interface LoadOptions {
  dir: string;
  network: number;
  passphrase: string | undefined;
  /** Tests / local chain only: accept a keystore whose scrypt N is below MIN_SCRYPT_N. */
  allowWeakKdf?: boolean;
}

async function loadOne(file: string, role: KeyRole, index: number, o: LoadOptions): Promise<Wallet> {
  if (!existsSync(file)) throw new KeyPolicyError(`keystore file missing: ${file} (run scripts/keygen.ts)`);
  const text = readFileSync(file, "utf8");
  if (!isKeystoreJson(text)) throw new KeyPolicyError(`${file} is not an encrypted keystore v3 file`);
  let j: any;
  try { j = JSON.parse(text); } catch { throw new KeyPolicyError(`${file} is not valid JSON`); }
  const m = j["x-lab"] as LabMarker | undefined;
  if (!m || m.purpose !== "testnet-only" || m.tool !== "cryptlotto-custody-lab/keygen") {
    throw new KeyPolicyError(`${file} was not generated by the lab keygen as a testnet-only key; refusing to use an imported key`);
  }
  if (m.role !== role || m.index !== index) throw new KeyPolicyError(`${file}: marker says ${m.role}#${m.index}, expected ${role}#${index}`);
  if (m.network !== o.network) throw new KeyPolicyError(`${file}: generated for network ${m.network}, expected ${o.network}`);
  // ethers writes the section as "Crypto" (capital C); accept either spelling. Unknown/absent KDF params => 0 => refused.
  const n = Number((j.Crypto ?? j.crypto)?.kdfparams?.n ?? 0);
  if (n < MIN_SCRYPT_N && !o.allowWeakKdf) throw new KeyPolicyError(`${file}: scrypt N=${n} is below the minimum ${MIN_SCRYPT_N}`);
  assertPassphraseAcceptable(o.passphrase);
  registerSecret(o.passphrase);
  let account;
  try {
    account = await decryptKeystoreJson(text, o.passphrase);
  } catch {
    throw new KeyPolicyError(`${file}: could not decrypt (wrong passphrase or corrupt file)`); // no details, no key material
  }
  registerSecret(account.privateKey);
  assertKeyIsNotInsecure(account.privateKey);
  if (getAddress(account.address) !== getAddress(j.address.startsWith("0x") ? j.address : "0x" + j.address)) {
    throw new KeyPolicyError(`${file}: decrypted address does not match the file address`);
  }
  return new Wallet(account.privateKey);
}

export interface LoadedKeys {
  manifest: KeystoreManifest;
  deployer: Wallet;
  owners: Wallet[];
}

/** Public manifest (addresses only): readable BEFORE any passphrase or decryption is needed. */
export function readManifest(dir: string, network: number): KeystoreManifest {
  const mf = join(resolve(dir), "manifest.json");
  if (!existsSync(mf)) throw new KeyPolicyError(`no keystore manifest at ${resolve(dir)} (run scripts/keygen.ts)`);
  let manifest: KeystoreManifest;
  try { manifest = JSON.parse(readFileSync(mf, "utf8")) as KeystoreManifest; } catch { throw new KeyPolicyError(`manifest at ${mf} is unreadable/corrupt`); }
  if (!Array.isArray(manifest.owners) || manifest.owners.length !== OWNER_COUNT || !manifest.deployer) throw new KeyPolicyError("manifest is incomplete");
  if (manifest.network !== network) throw new KeyPolicyError(`manifest network ${manifest.network} != expected ${network}`);
  return manifest;
}

/** Loads and validates the whole lab key set. Every inconsistency aborts. */
export async function loadLabKeystore(o: LoadOptions): Promise<LoadedKeys> {
  const dir = resolve(o.dir);
  const manifest = readManifest(dir, o.network);
  const deployer = await loadOne(fileFor(dir, "deployer", 0), "deployer", 0, o);
  const owners: Wallet[] = [];
  for (let i = 1; i <= OWNER_COUNT; i++) owners.push(await loadOne(fileFor(dir, "owner", i), "owner", i, o));
  const all = [deployer, ...owners].map((w) => getAddress(w.address));
  if (new Set(all).size !== all.length) throw new KeyPolicyError("deployer/owner addresses are not all distinct");
  if (getAddress(deployer.address) !== getAddress(manifest.deployer)) throw new KeyPolicyError("deployer address differs from manifest");
  owners.forEach((w, i) => {
    if (getAddress(w.address) !== getAddress(manifest.owners[i])) throw new KeyPolicyError(`owner-${i + 1} address differs from manifest`);
  });
  return { manifest, deployer, owners };
}

/**
 * Operator acknowledgement: the person funding the deployer must state the address they funded
 * (LAB_DEPLOYER_ADDRESS_ACK). Prevents running with the wrong keystore directory.
 */
export function assertDeployerAcknowledged(deployerAddress: string, env: Record<string, string | undefined> = process.env): void {
  const ack = env.LAB_DEPLOYER_ADDRESS_ACK;
  if (!ack) throw new KeyPolicyError("LAB_DEPLOYER_ADDRESS_ACK is not set: state the deployer address you funded (from manifest.json)");
  let a: string;
  try { a = getAddress(ack); } catch { throw new KeyPolicyError("LAB_DEPLOYER_ADDRESS_ACK is not a valid address"); }
  if (a !== getAddress(deployerAddress)) throw new KeyPolicyError(`LAB_DEPLOYER_ADDRESS_ACK (${a}) does not match the keystore deployer (${getAddress(deployerAddress)})`);
}

/** The key directory must be git-ignored so a later `git add -A` cannot stage encrypted keys. */
export function isPathGitIgnored(path: string, run: (cmd: string, args: string[]) => number): boolean {
  return run("git", ["check-ignore", "-q", path]) === 0;
}
