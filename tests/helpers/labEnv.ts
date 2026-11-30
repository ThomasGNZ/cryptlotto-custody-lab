import type { Wallet } from "ethers";
import type Safe from "@safe-global/protocol-kit";
import type { SafeTransaction } from "@safe-global/types-kit";
import { LocalProvider } from "./anvil.js";
import { deploy } from "./contracts.js";
import { installSafeInfra } from "../../src/safe/localInfra.js";
import { createLabOwners, newLabWallet, deployLabSafe, connectLabSafe, fundLocal, LAB_THRESHOLD, type LabOwner } from "../../src/safe/labSafe.js";
import { mergeSignatures, signAsOwner } from "../../src/safe/proposal.js";

export interface LabEnv {
  provider: LocalProvider;
  deployer: Wallet;
  owners: LabOwner[];
  safe: Safe;
  safeAddress: string;
  token: any;
  tokenAddress: string;
}

let salt = 0;
/** Fresh isolated Safe 3/5 + funded token on the shared local anvil. */
export async function makeLabEnv(opts: { fund?: bigint } = {}): Promise<LabEnv> {
  const provider = new LocalProvider();
  await installSafeInfra(provider);
  const owners = createLabOwners();
  const deployer = newLabWallet().connect(provider) as Wallet;
  await fundLocal(provider, deployer.address);
  for (const o of owners) await fundLocal(provider, o.address);
  const r = await deployLabSafe(provider, deployer, {
    owners: owners.map((o) => o.address),
    threshold: LAB_THRESHOLD,
    saltNonce: `${Date.now()}${String(salt++).padStart(3, "0")}`,
  });
  const safeAddress = await r.safe.getAddress();
  const token = await deploy(deployer, "TestToken.sol", "TestToken");
  const tokenAddress = await token.getAddress();
  await (await token.mint(safeAddress, opts.fund ?? 1_000_000_000n)).wait();
  const safe = await connectLabSafe(provider, safeAddress, owners[0].wallet);
  return { provider, deployer, owners, safe, safeAddress, token, tokenAddress };
}

/** Signs with the given owner indices and merges into one transaction. */
export async function signWith(env: LabEnv, tx: SafeTransaction, idx: number[]): Promise<SafeTransaction> {
  const signed = await Promise.all(idx.map((i) => signAsOwner(env.provider, env.safeAddress, env.owners[i].wallet, tx)));
  return mergeSignatures(signed[0], signed.slice(1));
}

export async function execute(env: LabEnv, tx: SafeTransaction) {
  const res = await env.safe.executeTransaction(tx);
  const receipt = await env.provider.waitForTransaction(res.hash);
  return { hash: res.hash, status: receipt?.status, gasUsed: receipt?.gasUsed };
}

export { LAB_THRESHOLD };
