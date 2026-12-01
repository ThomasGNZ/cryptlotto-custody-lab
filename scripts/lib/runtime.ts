import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import type { JsonRpcProvider, Wallet } from "ethers";
import { createGuardedProvider, loadLabConfig } from "../../src/security/networkGuard.js";
import { installSafeInfra } from "../../src/safe/localInfra.js";
import { createLabOwners, fundLocal, newLabWallet } from "../../src/safe/labSafe.js";
import { assertDeployerAcknowledged, assertSafeKeyEnvironment, isPathGitIgnored, KeyPolicyError, loadLabKeystore, readManifest } from "../../src/security/keys.js";
import { loadDotEnvSafely } from "../../src/security/envFile.js";
import { redactSecrets } from "../../src/security/secrets.js";
import { readPassphrase } from "../../src/security/passphrase.js";

export const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));

/** Where generated evidence goes. `LAB_EVIDENCE_DIR` lets tests keep local runs away from the real evidence/ folder. */
export function evidenceDir(sub: string): string {
  return resolve(process.env.LAB_EVIDENCE_DIR ?? resolve(REPO_ROOT, "evidence"), sub);
}

/** All script output goes through here: registered secrets and URL paths are redacted. */
export function logSafe(...args: unknown[]): void {
  const text = args.map((a) => (typeof a === "string" ? a : JSON.stringify(a, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2))).join(" ");
  console.log(redactSecrets(text));
}

/** Top-level wrapper: errors are printed redacted (message only, no stack) and the process exits non-zero. */
export async function main(fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (e) {
    console.error(redactSecrets(`${(e as Error).name ?? "Error"}: ${(e as Error).message}`).slice(0, 600));
    process.exit(1);
  }
}

/**
 * Every sending script starts here, in this order, each step fail-closed:
 *  1. .env is loaded safely (no secrets allowed in the file) and the environment must hold no raw key material;
 *  2. network config + live chain-id verification through the guard;
 *  3. chain 31337: ephemeral throwaway keys; chain 80002: encrypted keystore only, git-ignored, operator-acknowledged.
 */
export async function labRuntime(): Promise<{ cfg: ReturnType<typeof loadLabConfig>; provider: JsonRpcProvider; deployer: Wallet; owners: Wallet[] }> {
  loadDotEnvSafely(resolve(REPO_ROOT, ".env"));
  assertSafeKeyEnvironment();
  const cfg = loadLabConfig();
  const provider = (await createGuardedProvider(cfg)) as JsonRpcProvider;
  if (cfg.chainId === 31337n) {
    await installSafeInfra(provider);
    const deployer = newLabWallet().connect(provider) as Wallet;
    await fundLocal(provider, deployer.address);
    return { cfg, provider, deployer, owners: createLabOwners().map((o) => o.wallet) };
  }
  const dir = resolve(REPO_ROOT, process.env.LAB_KEYSTORE_DIR ?? `.lab-keys/${cfg.chainId}`);
  // a key directory inside this repo MUST be git-ignored; one outside the repo cannot be staged by this repo
  const inside = resolve(dir).toLowerCase().startsWith(resolve(REPO_ROOT).toLowerCase());
  const ignored = !inside || isPathGitIgnored(dir.replace(REPO_ROOT, "").replace(/\\/g, "/") + "/x", (c, a) => spawnSync(c, a, { cwd: REPO_ROOT }).status ?? 1);
  if (!ignored) throw new KeyPolicyError(`${dir} is not git-ignored; refusing to use a key directory that could be committed`);
  // acknowledge the (public) deployer address BEFORE any passphrase use or decryption
  assertDeployerAcknowledged(readManifest(dir, Number(cfg.chainId)).deployer);
  // passphrase AT RUN TIME: hidden prompt on a terminal, environment variable only without a terminal; always scrubbed from the env
  const passphrase = await readPassphrase({ prompt: "Keystore passphrase: " });
  const keys = await loadLabKeystore({ dir, network: Number(cfg.chainId), passphrase });
  assertDeployerAcknowledged(keys.deployer.address);
  return { cfg, provider, deployer: keys.deployer.connect(provider) as Wallet, owners: keys.owners };
}

export function artifact(file: string, name: string) {
  const j = JSON.parse(readFileSync(new URL(`../../out/${file}/${name}.json`, import.meta.url), "utf8"));
  return { abi: j.abi, bytecode: j.bytecode.object as string };
}
