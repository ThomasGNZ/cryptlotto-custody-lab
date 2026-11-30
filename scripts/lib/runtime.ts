import "dotenv/config";
import { readFileSync } from "node:fs";
import { Wallet, type JsonRpcProvider } from "ethers";
import { createGuardedProvider, loadLabConfig } from "../../src/security/networkGuard.js";
import { installSafeInfra } from "../../src/safe/localInfra.js";
import { fundLocal, newLabWallet } from "../../src/safe/labSafe.js";

/** Every script starts here: config validated, chain id verified against the live RPC, keys never printed. */
export async function labRuntime() {
  const cfg = loadLabConfig();
  const provider = (await createGuardedProvider(cfg)) as JsonRpcProvider;
  let deployer: Wallet;
  if (cfg.chainId === 31337n) {
    await installSafeInfra(provider);
    deployer = newLabWallet().connect(provider) as Wallet;
    await fundLocal(provider, deployer.address);
  } else {
    const k = process.env.LAB_FUNDER_PRIVATE_KEY;
    if (!k) throw new Error("Amoy runs need LAB_FUNDER_PRIVATE_KEY (a throwaway testnet key, never a production key) in .env");
    deployer = new Wallet(k, provider);
  }
  return { cfg, provider, deployer };
}

export function artifact(file: string, name: string) {
  const j = JSON.parse(readFileSync(new URL(`../../out/${file}/${name}.json`, import.meta.url), "utf8"));
  return { abi: j.abi, bytecode: j.bytecode.object as string };
}
