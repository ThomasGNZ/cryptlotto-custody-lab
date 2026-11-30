import { readFileSync } from "node:fs";
import { ContractFactory, type Wallet, type BaseContract } from "ethers";

/** Loads a forge artifact (run `forge build` first). */
export function artifact(file: string, name: string): { abi: unknown[]; bytecode: string } {
  const j = JSON.parse(readFileSync(new URL(`../../out/${file}/${name}.json`, import.meta.url), "utf8"));
  return { abi: j.abi, bytecode: j.bytecode.object };
}

export async function deploy(signer: Wallet, file: string, name: string, args: unknown[] = []): Promise<BaseContract & Record<string, any>> {
  const a = artifact(file, name);
  const f = new ContractFactory(a.abi as never, a.bytecode, signer);
  const c = await f.deploy(...args);
  await c.waitForDeployment();
  return c as never;
}
