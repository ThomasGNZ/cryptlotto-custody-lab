/**
 * Generates the encrypted lab keystore (1 deployer + 5 Safe owners) for a TESTNET.
 *
 *   npm run keygen -- --network 80002      (asks for the passphrase twice, hidden; nothing is stored)
 *   Non-interactive (CI/tests only): LAB_KEYSTORE_PASSPHRASE in the process environment; it is removed after reading.
 *
 * Prints ONLY public addresses. Fund ONLY the deployer address with testnet POL. Never reuse these keys elsewhere.
 */
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { createLabKeystore, assertSafeKeyEnvironment, isPathGitIgnored, KeyPolicyError } from "../src/security/keys.js";
import { loadDotEnvSafely } from "../src/security/envFile.js";
import { readPassphrase } from "../src/security/passphrase.js";
import { ALLOWED_CHAIN_IDS, assertChainIdAllowed } from "../src/security/networkGuard.js";
import { REPO_ROOT, logSafe, main } from "./lib/runtime.js";

await main(async () => {
  loadDotEnvSafely(resolve(REPO_ROOT, ".env"));
  assertSafeKeyEnvironment();
  const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : undefined; };
  const network = Number(arg("network") ?? "80002");
  const chain = assertChainIdAllowed(network);
  if (chain === 31337n) throw new KeyPolicyError(`Local chain keys are ephemeral; keygen is for ${ALLOWED_CHAIN_IDS.filter((c) => c !== 31337n).join(", ")}.`);
  const dir = resolve(REPO_ROOT, arg("dir") ?? `.lab-keys/${network}`);
  const rel = dir.replace(REPO_ROOT, "").replace(/\\/g, "/");
  if (!isPathGitIgnored(`${rel}/manifest.json`, (c, a) => spawnSync(c, a, { cwd: REPO_ROOT }).status ?? 1)) {
    throw new KeyPolicyError(`${dir} is not git-ignored; refusing to create keys where they could be committed`);
  }
  const passphrase = await readPassphrase({ prompt: "New keystore passphrase: ", confirm: true });
  const m = await createLabKeystore({ dir, network, passphrase });
  logSafe({ created: dir, network, deployer_address_FUND_THIS_ONLY: m.deployer, owner_addresses: m.owners, scrypt_N: m.scrypt.N });
  logSafe("Next: fund the deployer with testnet POL, then export LAB_DEPLOYER_ADDRESS_ACK=<deployer address above>. No key or passphrase was printed.");
});
