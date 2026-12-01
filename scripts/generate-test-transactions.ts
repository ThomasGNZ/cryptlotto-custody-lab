/** Builds and signs (3 of 5) a transfer, a batch and an admin proposal; writes proposals + signatures (no keys). Executes nothing. */
import { ContractFactory, Interface, getAddress } from "ethers";
import { mkdirSync, writeFileSync } from "node:fs";
import { labRuntime, artifact, logSafe, main, evidenceDir } from "./lib/runtime.js";
import { resolve } from "node:path";
import { deployLabSafe, LAB_THRESHOLD } from "../src/safe/labSafe.js";
import { mergeSignatures, signAsOwner } from "../src/safe/proposal.js";

await main(async () => {
const { cfg, provider, deployer, owners: ownerWallets } = await labRuntime();
const owners = ownerWallets.map((w) => ({ wallet: w, address: w.address }));
const { safe } = await deployLabSafe(provider, deployer, { owners: owners.map((o) => o.address), threshold: LAB_THRESHOLD, saltNonce: String(Date.now()) });
const safeAddress = await safe.getAddress();
const t = artifact("TestToken.sol", "TestToken");
const token = await (await new ContractFactory(t.abi, t.bytecode, deployer).deploy()).waitForDeployment();
const tokenAddress = await token.getAddress();
const erc20 = new Interface(["function transfer(address,uint256)"]);
const R = [getAddress("0x0000000000000000000000000000000000001001"), getAddress("0x0000000000000000000000000000000000001002")];

const proposals = {
  erc20_transfer: await safe.createTransaction({ transactions: [{ to: tokenAddress, value: "0", data: erc20.encodeFunctionData("transfer", [R[0], 1_000_000n]) }] }),
  batch_multisend_callonly: await safe.createTransaction({ transactions: R.map((r) => ({ to: tokenAddress, value: "0", data: erc20.encodeFunctionData("transfer", [r, 1n]) })), onlyCalls: true }),
  admin_change_threshold: await safe.createChangeThresholdTx(2),
};
const out: Record<string, unknown> = { chain_id: Number(cfg.chainId), safe: safeAddress, owners: owners.map((o) => o.address), threshold: LAB_THRESHOLD, proposals: {} };
for (const [name, tx] of Object.entries(proposals)) {
  const signed = mergeSignatures(await signAsOwner(provider, safeAddress, owners[0].wallet, tx), [
    await signAsOwner(provider, safeAddress, owners[1].wallet, tx),
    await signAsOwner(provider, safeAddress, owners[2].wallet, tx),
  ]);
  (out.proposals as Record<string, unknown>)[name] = { data: signed.data, signatures: [...signed.signatures.values()].map((s) => ({ signer: s.signer, data: s.data })) };
}
mkdirSync(evidenceDir("transactions"), { recursive: true });
writeFileSync(resolve(evidenceDir("transactions"), `proposals-${cfg.chainId}.json`), JSON.stringify(out, null, 2));
logSafe(`wrote proposals-${cfg.chainId}.json (${Object.keys(proposals).join(", ")}); nothing executed`);
});
