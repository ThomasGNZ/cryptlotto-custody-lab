import { ContractFactory } from "ethers";
import { mkdirSync, writeFileSync } from "node:fs";
import { labRuntime, artifact, logSafe, main } from "./lib/runtime.js";

await main(async () => {
const { cfg, deployer } = await labRuntime();
const t = artifact("TestToken.sol", "TestToken");
const token = await (await new ContractFactory(t.abi, t.bytecode, deployer).deploy()).waitForDeployment();
const b = artifact("TestBatch.sol", "TestBatch");
const batch = await (await new ContractFactory(b.abi, b.bytecode, deployer).deploy(await token.getAddress())).waitForDeployment();
const out = { chain_id: Number(cfg.chainId), network: cfg.networkName, TestToken: await token.getAddress(), TestBatch: await batch.getAddress(), deployed_at: new Date().toISOString() };
mkdirSync(new URL("../evidence/transactions/", import.meta.url), { recursive: true });
writeFileSync(new URL(`../evidence/transactions/deploy-${cfg.chainId}.json`, import.meta.url), JSON.stringify(out, null, 2));
logSafe(out);
});
