/**
 * Phase-2 audit: end-to-end Safe 3/5 validation on local anvil, reading state through an INDEPENDENT raw ethers
 * contract (not protocol-kit) so the SDK is not the only witness of its own result.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { Contract, Interface, getAddress, keccak256 } from "ethers";
import { LocalProvider } from "../helpers/anvil.js";
import { deploy } from "../helpers/contracts.js";
import { installSafeInfra, loadSafeFixture } from "../../src/safe/localInfra.js";
import { createLabOwners, deployLabSafe, fundLocal, newLabWallet, LAB_THRESHOLD, type LabOwner } from "../../src/safe/labSafe.js";
import { checkSignaturesOnChain, mergeSignatures, proposeErc20Transfer, signAsOwner, signRaw, validateSignatures } from "../../src/safe/proposal.js";
import type Safe from "@safe-global/protocol-kit";
import type { Wallet } from "ethers";

const SAFE_ABI = [
  "function getOwners() view returns (address[])",
  "function getThreshold() view returns (uint256)",
  "function nonce() view returns (uint256)",
  "function VERSION() view returns (string)",
  "function isOwner(address) view returns (bool)",
  "event SafeMultiSigTransaction(address to,uint256 value,bytes data,uint8 operation,uint256 safeTxGas,uint256 baseGas,uint256 gasPrice,address gasToken,address payable refundReceiver,bytes signatures,bytes additionalInfo)",
];
const R1 = getAddress("0x0000000000000000000000000000000000002001");
const provider = new LocalProvider();
let owners: LabOwner[];
let deployer: Wallet;
let safe: Safe;
let safeAddress: string;
let raw: Contract;
let token: any;
let tokenAddress: string;

beforeAll(async () => {
  await installSafeInfra(provider);
  owners = createLabOwners();
  deployer = newLabWallet().connect(provider) as Wallet;
  await fundLocal(provider, deployer.address);
  for (const o of owners) await fundLocal(provider, o.address);
  safe = (await deployLabSafe(provider, deployer, { owners: owners.map((o) => o.address), threshold: LAB_THRESHOLD, saltNonce: String(Date.now()) })).safe;
  safeAddress = await safe.getAddress();
  raw = new Contract(safeAddress, SAFE_ABI, provider);
  token = await deploy(deployer, "TestToken.sol", "TestToken");
  tokenAddress = await token.getAddress();
  await (await token.mint(safeAddress, 100_000_000n)).wait();
});

describe("Safe 3/5 (local anvil) 10-step validation", () => {
  it("1. Safe infrastructure installed: code hashes equal the published canonical hashes", async () => {
    for (const c of Object.values(loadSafeFixture().contracts)) expect(keccak256(await provider.getCode(c.address))).toBe(c.codeHash);
  });
  it("2. five independent owners: distinct addresses and keys, none is the Safe, deployer or token", () => {
    expect(new Set(owners.map((o) => o.address)).size).toBe(5);
    expect(new Set(owners.map((o) => o.wallet.privateKey)).size).toBe(5);
    for (const o of owners) expect([safeAddress, deployer.address, tokenAddress].map(getAddress)).not.toContain(getAddress(o.address));
  });
  it("3-5. Safe exists; owners and threshold verified ON-CHAIN through an independent contract binding", async () => {
    expect(await provider.getCode(safeAddress)).not.toBe("0x");
    expect(await raw.VERSION()).toBe("1.4.1");
    expect([...(await raw.getOwners())].map(getAddress).sort()).toEqual(owners.map((o) => getAddress(o.address)).sort());
    expect(await raw.getThreshold()).toBe(3n);
    for (const o of owners) expect(await raw.isOwner(o.address)).toBe(true);
    expect(await raw.isOwner(deployer.address)).toBe(false);
  });
  it("6-10. propose, sign with 3 owners, verify signatures, execute, verify final state", async () => {
    const amount = 12_345_678n;
    const nonce0 = await raw.nonce();
    const safeBal0 = await token.balanceOf(safeAddress);
    const tx = await proposeErc20Transfer(safe, tokenAddress, R1, amount);                       // 6
    expect(BigInt(tx.data.nonce)).toBe(nonce0);
    const signed = mergeSignatures(await signAsOwner(provider, safeAddress, owners[0].wallet, tx), [  // 7
      await signAsOwner(provider, safeAddress, owners[2].wallet, tx), await signAsOwner(provider, safeAddress, owners[4].wallet, tx)]);
    expect(signed.signatures.size).toBe(3);
    const v = await validateSignatures(provider, safe, signed);                                    // 8 (off-chain, independent ethers recovery)
    expect(v.problems).toEqual([]);
    await checkSignaturesOnChain(provider, safe, signed);                                          //   (on-chain)
    const res = await safe.executeTransaction(signed);                                             // 9
    const receipt = (await provider.waitForTransaction(res.hash))!;
    expect(receipt.status).toBe(1);
    // 10. final state
    expect(await token.balanceOf(R1)).toBe(amount);
    expect(await token.balanceOf(safeAddress)).toBe(safeBal0 - amount);
    expect(await raw.nonce()).toBe(nonce0 + 1n);
    expect((await raw.getThreshold())).toBe(3n);
    expect([...(await raw.getOwners())].map(getAddress).sort()).toEqual(owners.map((o) => getAddress(o.address)).sort());
    const ev = receipt.logs.map((l) => { try { return new Interface(SAFE_ABI).parseLog(l); } catch { return null; } }).filter((x) => x?.name === "SafeMultiSigTransaction");
    expect(ev).toHaveLength(1);
    expect(getAddress(ev[0]!.args.to)).toBe(getAddress(tokenAddress));
  });
});

describe("negative cases: each must leave balances and nonce unchanged", () => {
  async function state() { return { nonce: await raw.nonce(), r1: await token.balanceOf(R1), safe: await token.balanceOf(safeAddress) }; }

  it("N1 two signatures do not reach the quorum", async () => {
    const s0 = await state();
    const tx = await proposeErc20Transfer(safe, tokenAddress, R1, 1n);
    const two = mergeSignatures(await signAsOwner(provider, safeAddress, owners[0].wallet, tx), [await signAsOwner(provider, safeAddress, owners[1].wallet, tx)]);
    expect((await validateSignatures(provider, safe, two)).ok).toBe(false);
    await expect(checkSignaturesOnChain(provider, safe, two)).rejects.toThrow();
    await expect(safe.executeTransaction(two)).rejects.toThrow();
    expect(await state()).toEqual(s0);
  });
  it("N2 a non-owner signature is rejected and does not complete a 2+1 quorum", async () => {
    const s0 = await state();
    const tx = await proposeErc20Transfer(safe, tokenAddress, R1, 1n);
    const outsider = newLabWallet();
    const two = mergeSignatures(await signAsOwner(provider, safeAddress, owners[0].wallet, tx), [await signAsOwner(provider, safeAddress, owners[1].wallet, tx)]);
    two.addSignature(await signRaw(provider, safeAddress, outsider, tx));
    expect(two.signatures.size).toBe(3);
    const v = await validateSignatures(provider, safe, two);
    expect(v.ok).toBe(false);
    expect(v.problems.join()).toMatch(/not an owner/);
    await expect(safe.executeTransaction(two)).rejects.toThrow();
    expect(await state()).toEqual(s0);
  });
  it("N3 signatures over modified data (recipient, amount) are rejected", async () => {
    const s0 = await state();
    const legit = await proposeErc20Transfer(safe, tokenAddress, R1, 5n);
    const signed = mergeSignatures(await signAsOwner(provider, safeAddress, owners[0].wallet, legit), [
      await signAsOwner(provider, safeAddress, owners[1].wallet, legit), await signAsOwner(provider, safeAddress, owners[2].wallet, legit)]);
    for (const [to, amt] of [[getAddress("0x0000000000000000000000000000000000bad002"), 5n], [R1, 6n]] as const) {
      const forged = await proposeErc20Transfer(safe, tokenAddress, to, amt);
      [...signed.signatures.values()].forEach((s) => forged.addSignature(s));
      expect((await validateSignatures(provider, safe, forged)).ok).toBe(false);
      await expect(safe.executeTransaction(forged)).rejects.toThrow();
    }
    expect(await state()).toEqual(s0);
  });
  it("N4 an incorrect nonce is rejected (too high and too low)", async () => {
    const s0 = await state();
    for (const delta of [1, 5]) {
      const tx = await safe.createTransaction({ transactions: [{ to: tokenAddress, value: "0", data: new Interface(["function transfer(address,uint256)"]).encodeFunctionData("transfer", [R1, 1n]) }], options: { nonce: Number(s0.nonce) + delta } });
      const signed = mergeSignatures(await signAsOwner(provider, safeAddress, owners[0].wallet, tx), [
        await signAsOwner(provider, safeAddress, owners[1].wallet, tx), await signAsOwner(provider, safeAddress, owners[2].wallet, tx)]);
      await expect(safe.executeTransaction(signed)).rejects.toThrow();
    }
    // a signature set made for the PAST nonce (already consumed) is rejected too
    const past = await safe.createTransaction({ transactions: [{ to: tokenAddress, value: "0", data: "0x" }], options: { nonce: Number(s0.nonce) - 1 } });
    const signedPast = mergeSignatures(await signAsOwner(provider, safeAddress, owners[0].wallet, past), [
      await signAsOwner(provider, safeAddress, owners[1].wallet, past), await signAsOwner(provider, safeAddress, owners[2].wallet, past)]);
    await expect(safe.executeTransaction(signedPast)).rejects.toThrow();
    expect(await state()).toEqual(s0);
  });
});
