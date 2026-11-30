/** Measures REAL gas on local anvil (EVM cancun, same bytecode as Amoy) for the Amoy cost estimate. Writes a JSON report. */
import { describe, it, expect } from "vitest";
import { Interface, getAddress } from "ethers";
import { mkdirSync, writeFileSync } from "node:fs";
import { LocalProvider } from "../helpers/anvil.js";
import { makeLabEnv, signWith } from "../helpers/labEnv.js";
import { deploy } from "../helpers/contracts.js";
import { newLabWallet } from "../../src/safe/labSafe.js";
import { proposeErc20Transfer } from "../../src/safe/proposal.js";

const R = [1, 2, 3].map((n) => getAddress("0x" + (0x3000 + n).toString(16).padStart(40, "0")));
describe("gas measurement (local anvil)", () => {
  it("measures the operations of the Amoy plan", async () => {
    const e = await makeLabEnv();
    const p = e.provider as LocalProvider;
    const lastGas = async () => Number((await p.getBlock("latest"))!.gasUsed); // automine: one tx per block
    const out: Record<string, number> = {};

    // deployments (fresh env already deployed a Safe + token; measure again explicitly)
    const t = await deploy(e.deployer, "TestToken.sol", "TestToken"); out.deploy_TestToken = await lastGas();
    await deploy(e.deployer, "TestBatch.sol", "TestBatch", [await t.getAddress()]); out.deploy_TestBatch = await lastGas();
    await (await t.mint(e.safeAddress, 1_000_000n)).wait(); out.token_mint = await lastGas();

    const tx = await proposeErc20Transfer(e.safe, e.tokenAddress, R[0], 1n);
    await e.safe.executeTransaction(await signWith(e, tx, [0, 1, 2])); out.safe_exec_erc20_transfer_3sigs = await lastGas();
    const erc20 = new Interface(["function transfer(address,uint256)"]);
    const batch = await e.safe.createTransaction({ transactions: R.map((r) => ({ to: e.tokenAddress, value: "0", data: erc20.encodeFunctionData("transfer", [r, 1n]) })), onlyCalls: true });
    await e.safe.executeTransaction(await signWith(e, batch, [0, 1, 2])); out.safe_exec_batch_3_transfers = await lastGas();
    const add = await e.safe.createAddOwnerTx({ ownerAddress: newLabWallet().address, threshold: 3 });
    await e.safe.executeTransaction(await signWith(e, add, [0, 1, 2])); out.safe_exec_addOwner = await lastGas();
    const thr = await e.safe.createChangeThresholdTx(3);
    await e.safe.executeTransaction(await signWith(e, thr, [0, 1, 2])); out.safe_exec_changeThreshold = await lastGas();

    // Safe proxy deployment: measured from a fresh creation
    const { deployLabSafe, createLabOwners } = await import("../../src/safe/labSafe.js");
    await deployLabSafe(p, e.deployer, { owners: createLabOwners().map((o) => o.address), threshold: 3, saltNonce: String(Date.now()) + "9" });
    out.deploy_SafeProxy_createProxyWithNonce = await lastGas();

    for (const v of Object.values(out)) expect(v).toBeGreaterThan(20_000);
    mkdirSync(new URL("../../evidence/reports/", import.meta.url), { recursive: true });
    writeFileSync(new URL("../../evidence/reports/gas-measured-local.json", import.meta.url), JSON.stringify({
      measured_at: new Date().toISOString(), environment: "local anvil 31337, evm cancun, solc 0.8.28, optimizer 200 runs; Safe v1.4.1 SafeL2",
      note: "Gas units measured by execution. USD/POL cost depends on Amoy gas price (NOT measured here).", gas_used: out,
    }, null, 2));
  });
});
