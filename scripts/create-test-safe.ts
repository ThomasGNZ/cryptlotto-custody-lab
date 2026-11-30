import { mkdirSync, writeFileSync } from "node:fs";
import { labRuntime } from "./lib/runtime.js";
import { createLabOwners, deployLabSafe, LAB_THRESHOLD } from "../src/safe/labSafe.js";

const { cfg, provider, deployer } = await labRuntime();
const owners = createLabOwners(); // ephemeral, in memory only: addresses are recorded, keys never are
const { safe, predictedAddress } = await deployLabSafe(provider, deployer, { owners: owners.map((o) => o.address), threshold: LAB_THRESHOLD, saltNonce: String(Date.now()) });
const out = {
  chain_id: Number(cfg.chainId), network: cfg.networkName, safe_version: safe.getContractVersion(), safe: await safe.getAddress(), predicted: predictedAddress,
  owners: await safe.getOwners(), threshold: await safe.getThreshold(),
  note: "Owner keys were ephemeral and are NOT stored; this Safe cannot be operated after this process exits.",
};
mkdirSync(new URL("../evidence/transactions/", import.meta.url), { recursive: true });
writeFileSync(new URL(`../evidence/transactions/safe-${cfg.chainId}.json`, import.meta.url), JSON.stringify(out, null, 2));
console.log(out);
