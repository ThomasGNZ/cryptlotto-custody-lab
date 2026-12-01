/**
 * Owner recovery check (run it in a FRESH process, after restarting): recovers the 5 Safe owners from the encrypted
 * keystore, compares them with the public manifest and, when LAB_SAFE_ADDRESS is given, with the Safe's on-chain owners,
 * and signs with EVERY 3-of-5 subset (checked off-chain and with the Safe's own checkNSignatures: no transaction).
 *
 * Writes evidence/reports/owners-recovery-<chain>-<UTC>.json containing PUBLIC ADDRESSES ONLY.
 * Exit code: 0 = PASS, 1 = FAIL, 2 = NOT TESTED (incomplete). An incomplete or failed recovery is never a PASS.
 * `--execute` additionally executes ONE signed no-op, and is refused unless the RPC is loopback (local anvil).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { getAddress, type Wallet } from "ethers";
import { createGuardedProvider, loadLabConfig } from "../src/security/networkGuard.js";
import { assertDeployerAcknowledged, assertSafeKeyEnvironment, readManifest } from "../src/security/keys.js";
import { loadDotEnvSafely } from "../src/security/envFile.js";
import { redactSecrets, assertNoSecrets } from "../src/security/secrets.js";
import { evaluateRecovery, checkAllThreeOfFive, type RecoveryVerdict, type SubsetCheck } from "../src/safe/ownerRecovery.js";
import { loadLabKeystore } from "../src/security/keys.js";
import { readPassphrase } from "../src/security/passphrase.js";
import { REPO_ROOT, evidenceDir, logSafe } from "./lib/runtime.js";
import type { JsonRpcProvider } from "ethers";

loadDotEnvSafely(resolve(REPO_ROOT, ".env"));
const startedAt = new Date().toISOString();
const execute = process.argv.includes("--execute");
let verdict: RecoveryVerdict = { status: "FAIL", reasons: ["not evaluated"] };
let chainId = 0;
let manifestOwners: string[] = [];
let recovered: (string | null)[] = [];
let onchainOwners: string[] | undefined;
let checks: SubsetCheck[] | undefined;
let safe: string | undefined;
let executedHash: string | undefined;
let onchainThreshold: number | undefined;
let nonceBefore: number | undefined;
let nonceAfter: number | undefined;
const problems: string[] = [];

try {
  assertSafeKeyEnvironment();
  const cfg = loadLabConfig();
  chainId = Number(cfg.chainId);
  if (execute && !/^(127\.0\.0\.1|localhost|\[::1\])$/.test(new URL(cfg.rpcUrl).hostname)) throw new Error("--execute is only allowed against a loopback (local) RPC");
  if (cfg.chainId === 31337n) throw new Error("this check is for persisted keystores (chain 80002); chain 31337 keys are ephemeral");
  const dir = resolve(REPO_ROOT, process.env.LAB_KEYSTORE_DIR ?? `.lab-keys/${chainId}`);
  const manifest = readManifest(dir, chainId);
  manifestOwners = manifest.owners;
  assertDeployerAcknowledged(manifest.deployer);
  const passphrase = await readPassphrase({ prompt: "Keystore passphrase: " });
  let keys: Awaited<ReturnType<typeof loadLabKeystore>> | undefined;
  try {
    keys = await loadLabKeystore({ dir, network: chainId, passphrase });
    recovered = keys.owners.map((w) => getAddress(w.address));
  } catch (e) {
    problems.push("key recovery failed: " + redactSecrets((e as Error).message).slice(0, 250));
    recovered = Array(5).fill(null);
  }
  safe = process.env.LAB_SAFE_ADDRESS ? getAddress(process.env.LAB_SAFE_ADDRESS) : undefined;
  if (keys && safe) {
    try {
      const provider = (await createGuardedProvider(cfg)) as JsonRpcProvider;
      const r = await checkAllThreeOfFive(provider, safe, keys.owners as Wallet[], { executeOnLocal: execute, executor: keys.deployer.connect(provider) as Wallet });
      onchainOwners = r.onchainOwners; checks = r.checks; executedHash = r.executedHash;
      onchainThreshold = r.threshold; nonceBefore = r.nonceBefore; nonceAfter = r.nonceAfter;
    } catch (e) {
      problems.push("Safe check failed: " + redactSecrets((e as Error).message).slice(0, 250));
    }
  }
  verdict = evaluateRecovery({ manifestOwners, recovered, onchainOwners, signingChecks: checks, onchainThreshold, nonceBefore, nonceAfter, executed: Boolean(executedHash) });
  if (problems.length) verdict = { status: "FAIL", reasons: [...problems, ...verdict.reasons] };
} catch (e) {
  verdict = { status: "FAIL", reasons: [redactSecrets((e as Error).message).slice(0, 300)] };
}

const record = {
  project: "CryptLotto Custody Lab",
  kind: "owners-recovery",
  status: verdict.status,
  reasons: verdict.reasons,
  chain_id: chainId,
  safe,
  manifest_owner_addresses: manifestOwners,
  recovered_owner_addresses: recovered,
  onchain_owner_addresses: onchainOwners ?? null,
  onchain_threshold: onchainThreshold ?? null,
  nonce_before: nonceBefore ?? null,
  nonce_after: nonceAfter ?? null,
  subsets_checked: checks?.length ?? 0,
  subsets_ok: checks?.filter((c) => c.offchainOk && c.onchainOk).length ?? 0,
  transactions_sent: executedHash ? 1 : 0,
  executed_tx: executedHash ?? null,
  signer_type: "software lab keys from encrypted keystore (NOT hardware)",
  started_at: startedAt,
  finished_at: new Date().toISOString(),
  note: "Public addresses only. Keys and passphrase are never written.",
};
const text = JSON.stringify(record, null, 2);
assertNoSecrets(text, "owners-recovery record");
const dir = evidenceDir("reports");
mkdirSync(dir, { recursive: true });
const file = resolve(dir, `owners-recovery-${chainId}-${record.finished_at.replace(/[:.]/g, "-")}.json`);
writeFileSync(file, text);
logSafe(`OWNERS RECOVERY ${verdict.status}${verdict.reasons.length ? ": " + verdict.reasons.join("; ") : ""} (subsets ok ${record.subsets_ok}/${record.subsets_checked}, tx sent ${record.transactions_sent}) -> ${file}`);
process.exit(verdict.status === "PASS" ? 0 : verdict.status === "FAIL" ? 1 : 2);
