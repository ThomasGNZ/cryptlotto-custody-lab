/**
 * Amoy preflight (READ-ONLY, sends no transaction).
 *   AMOY_RPC_PRIMARY=https://polygon-amoy-bor-rpc.publicnode.com AMOY_RPC_SECONDARY=https://polygon-amoy.drpc.org npx tsx scripts/amoy-preflight.ts
 * Optional: LAB_DEPLOYER_ADDRESS (public address from manifest.json), LAB_MIN_DEPLOYER_BALANCE_WEI.
 * Exit code 0 = GO, 1 = NO-GO (any discrepancy, error or timeout).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { getAddress } from "ethers";
import { runAmoyPreflight } from "../src/preflight/amoy.js";
import { loadDotEnvSafely } from "../src/security/envFile.js";
import { assertSafeKeyEnvironment } from "../src/security/keys.js";
import { REPO_ROOT, logSafe, main } from "./lib/runtime.js";

await main(async () => {
  loadDotEnvSafely(resolve(REPO_ROOT, ".env"));
  assertSafeKeyEnvironment();
  const primaryUrl = process.env.AMOY_RPC_PRIMARY, secondaryUrl = process.env.AMOY_RPC_SECONDARY;
  if (!primaryUrl || !secondaryUrl) throw new Error("Set AMOY_RPC_PRIMARY and AMOY_RPC_SECONDARY (two independent providers)");
  const result = await runAmoyPreflight({
    primaryUrl, secondaryUrl,
    deployerAddress: process.env.LAB_DEPLOYER_ADDRESS ? getAddress(process.env.LAB_DEPLOYER_ADDRESS) : undefined,
    minDeployerBalanceWei: process.env.LAB_MIN_DEPLOYER_BALANCE_WEI ? BigInt(process.env.LAB_MIN_DEPLOYER_BALANCE_WEI) : undefined,
  });
  const stamp = result.generated_at.replace(/[:.]/g, "-");
  const dir = resolve(REPO_ROOT, "evidence/reports");
  mkdirSync(dir, { recursive: true });
  const file = resolve(dir, `amoy-preflight-${stamp}.json`);
  writeFileSync(file, JSON.stringify(result, null, 2));
  for (const c of result.checks) logSafe(`${c.status} ${c.id} ${c.title} :: ${c.detail}`);
  logSafe(`VERDICT ${result.verdict} (transactions sent: ${result.transactions_sent}) -> ${file.replace(REPO_ROOT, "")}`);
  process.exit(result.verdict === "GO" ? 0 : 1);
});
