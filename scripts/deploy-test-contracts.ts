import { ContractFactory } from "ethers";
import { mkdirSync, writeFileSync } from "node:fs";
import { labRuntime, artifact, logSafe, main, evidenceDir } from "./lib/runtime.js";
import { resolve } from "node:path";

await main(async () => {
const { cfg, deployer } = await labRuntime();
const t = artifact("TestToken.sol", "TestToken");
const token = await (await new ContractFactory(t.abi, t.bytecode, deployer).deploy()).waitForDeployment();
const b = artifact("TestBatch.sol", "TestBatch");
const batch = await (await new ContractFactory(b.abi, b.bytecode, deployer).deploy(await token.getAddress())).waitForDeployment();
const out = { chain_id: Number(cfg.chainId), network: cfg.networkName, TestToken: await token.getAddress(), TestBatch: await batch.getAddress(), deployed_at: new Date().toISOString() };
mkdirSync(evidenceDir("transactions"), { recursive: true });
writeFileSync(resolve(evidenceDir("transactions"), `deploy-${cfg.chainId}.json`), JSON.stringify(out, null, 2));
logSafe(out);
});
