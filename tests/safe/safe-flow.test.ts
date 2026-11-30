import { describe, it, expect, beforeAll } from "vitest";
import { JsonRpcProvider, Wallet } from "ethers";
import type Safe from "@safe-global/protocol-kit";
import { LocalProvider } from "../helpers/anvil.js";
import { deploy } from "../helpers/contracts.js";
import { installSafeInfra } from "../../src/safe/localInfra.js";
import {
  createLabOwners,
  newLabWallet,
  deployLabSafe,
  connectLabSafe,
  fundLocal,
  LAB_THRESHOLD,
  type LabOwner,
} from "../../src/safe/labSafe.js";
import {
  proposeErc20Transfer,
  signAsOwner,
  mergeSignatures,
  signRaw,
  validateSignatures,
  checkSignaturesOnChain,
} from "../../src/safe/proposal.js";

let provider: JsonRpcProvider;
let owners: LabOwner[];
let deployer: Wallet;
let safeAddress: string;
let token: any;
let tokenAddress: string;
const recipient = "0x000000000000000000000000000000000000dEaD";

async function freshSafeFor(signer: Wallet): Promise<Safe> {
  return connectLabSafe(provider, safeAddress, signer);
}

beforeAll(async () => {
  provider = new LocalProvider();
  await installSafeInfra(provider);
  owners = createLabOwners();
  deployer = newLabWallet().connect(provider) as Wallet;
  await fundLocal(provider, deployer.address);
  for (const o of owners) await fundLocal(provider, o.address);
  const r = await deployLabSafe(provider, deployer, { owners: owners.map((o) => o.address), threshold: LAB_THRESHOLD });
  safeAddress = await r.safe.getAddress();
  token = await deploy(deployer, "TestToken.sol", "TestToken");
  tokenAddress = await token.getAddress();
  await (await token.mint(safeAddress, 1_000_000_000n)).wait();
});

describe("Safe 3/5 proposal -> signatures -> validation -> execution", () => {
  it("2 of 5 signatures are rejected both off-chain and on-chain, and execution reverts", async () => {
    const safe = await freshSafeFor(owners[0].wallet);
    const tx = await proposeErc20Transfer(safe, tokenAddress, recipient, 5_000_000n);
    const s1 = await signAsOwner(provider, safeAddress, owners[0].wallet, tx);
    const s2 = await signAsOwner(provider, safeAddress, owners[1].wallet, tx);
    const merged = mergeSignatures(s1, [s2]);
    expect(merged.signatures.size).toBe(2);

    const v = await validateSignatures(provider, safe, merged);
    expect(v.ok).toBe(false);
    expect(v.problems.join()).toMatch(/threshold 3/);
    await expect(checkSignaturesOnChain(provider, safe, merged)).rejects.toThrow();
    await expect(safe.executeTransaction(merged)).rejects.toThrow();
    expect(await token.balanceOf(recipient)).toBe(0n);
  });

  it("3 of 5 valid signatures validate off-chain and on-chain and execute the ERC-20 transfer", async () => {
    const safe = await freshSafeFor(owners[0].wallet);
    const tx = await proposeErc20Transfer(safe, tokenAddress, recipient, 7_000_000n);
    const signed = await Promise.all([0, 2, 4].map((i) => signAsOwner(provider, safeAddress, owners[i].wallet, tx)));
    const merged = mergeSignatures(signed[0], signed.slice(1));
    const v = await validateSignatures(provider, safe, merged);
    expect(v.problems).toEqual([]);
    expect(v.validSigners).toHaveLength(3);
    await expect(checkSignaturesOnChain(provider, safe, merged)).resolves.toBeUndefined();

    const before = await token.balanceOf(recipient);
    const res = await safe.executeTransaction(merged);
    await provider.waitForTransaction(res.hash);
    expect((await token.balanceOf(recipient)) - before).toBe(7_000_000n);
  });

  it("a signature from a non-owner is detected and does not count toward the threshold", async () => {
    const safe = await freshSafeFor(owners[0].wallet);
    const tx = await proposeErc20Transfer(safe, tokenAddress, recipient, 1_000_000n);
    const outsider = newLabWallet();
    const s0 = await signAsOwner(provider, safeAddress, owners[0].wallet, tx);
    const s1 = await signAsOwner(provider, safeAddress, owners[1].wallet, tx);
    // the SDK itself refuses non-owner signing
    await expect(signAsOwner(provider, safeAddress, outsider, tx)).rejects.toThrow(/only be signed by Safe owners/);
    const merged = mergeSignatures(s0, [s1]);
    merged.addSignature(await signRaw(provider, safeAddress, outsider, tx));
    const v = await validateSignatures(provider, safe, merged);
    expect(v.ok).toBe(false);
    expect(v.problems.join()).toMatch(/not an owner/);
    expect(v.validSigners).toHaveLength(2);
    await expect(checkSignaturesOnChain(provider, safe, merged)).rejects.toThrow();
  });
});
