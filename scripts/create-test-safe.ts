import { mkdirSync, writeFileSync } from "node:fs";
import { labRuntime, logSafe, main } from "./lib/runtime.js";
import { deployLabSafe, LAB_THRESHOLD } from "../src/safe/labSafe.js";

await main(async () => {
const { cfg, provider, deployer, owners } = await labRuntime(); // 31337: ephemeral; 80002: encrypted keystore
const { safe, predictedAddress } = await deployLabSafe(provider, deployer, { owners: owners.map((o) => o.address), threshold: LAB_THRESHOLD, saltNonce: String(Date.now()) });
const out = {
  chain_id: Number(cfg.chainId), network: cfg.networkName, safe_version: safe.getContractVersion(), safe: await safe.getAddress(), predicted: predictedAddress,
  owners: await safe.getOwners(), threshold: await safe.getThreshold(),
  note: cfg.chainId === 31337n ? "Local owner keys were ephemeral and are NOT stored." : "Owner keys are in the encrypted lab keystore (not in this file).",
};
mkdirSync(new URL("../evidence/transactions/", import.meta.url), { recursive: true });
writeFileSync(new URL(`../evidence/transactions/safe-${cfg.chainId}.json`, import.meta.url), JSON.stringify(out, null, 2));
logSafe(out);
});
