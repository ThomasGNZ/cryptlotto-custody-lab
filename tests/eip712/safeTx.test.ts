import { describe, it, expect, beforeAll } from "vitest";
import { Signature, Wallet, getAddress } from "ethers";
import type Safe from "@safe-global/protocol-kit";
import { LocalProvider } from "../helpers/anvil.js";
import { deploy } from "../helpers/contracts.js";
import { installSafeInfra } from "../../src/safe/localInfra.js";
import { createLabOwners, newLabWallet, deployLabSafe, connectLabSafe, fundLocal, LAB_THRESHOLD, type LabOwner } from "../../src/safe/labSafe.js";
import { proposeErc20Transfer } from "../../src/safe/proposal.js";
import {
  buildSafeTypedData, digestOf, domainSeparatorOf, messageFromTx, onChainDigest, recoverSigner,
  safeAcceptsSignature, safeView, signTypedDataWith, type SafeTypedData, type SafeTxMessage,
} from "../../src/eip712/safeTx.js";

const provider = new LocalProvider();
let owners: LabOwner[];
let owner: Wallet;
let safe: Safe;
let safeAddress: string;
let other: Safe;
let otherAddress: string;
let token: any;
let tokenAddress: string;
let msg: SafeTxMessage;
let td: SafeTypedData;
let goodSig: string;
const chainId = 31337n;
const recipient = "0x000000000000000000000000000000000000dEaD";

beforeAll(async () => {
  await installSafeInfra(provider);
  owners = createLabOwners();
  owner = owners[0].wallet;
  const deployer = newLabWallet().connect(provider) as Wallet;
  await fundLocal(provider, deployer.address);
  const addrs = owners.map((o) => o.address);
  const a = await deployLabSafe(provider, deployer, { owners: addrs, threshold: LAB_THRESHOLD, saltNonce: "1" });
  const b = await deployLabSafe(provider, deployer, { owners: addrs, threshold: LAB_THRESHOLD, saltNonce: "2" }); // same owners, different Safe
  safeAddress = await a.safe.getAddress();
  otherAddress = await b.safe.getAddress();
  safe = await connectLabSafe(provider, safeAddress, owner);
  other = b.safe;
  token = await deploy(deployer, "TestToken.sol", "TestToken");
  tokenAddress = await token.getAddress();
  const tx = await proposeErc20Transfer(safe, tokenAddress, recipient, 5_000_000n);
  msg = messageFromTx(tx);
  td = buildSafeTypedData({ chainId, verifyingContract: safeAddress }, msg);
  goodSig = await signTypedDataWith(owner, td);
});

describe("TEST-004/005 SafeTx EIP-712 positive", () => {
  it("domain separator and digest equal the Safe's own on-chain values and the SDK hash", async () => {
    expect(domainSeparatorOf(td)).toBe(await safeView(provider, safeAddress).domainSeparator());
    const onchain = await onChainDigest(provider, safeAddress, msg);
    expect(digestOf(td)).toBe(onchain);
    const sdkTx = await proposeErc20Transfer(safe, tokenAddress, recipient, 5_000_000n);
    expect(await safe.getTransactionHash(sdkTx)).toBe(onchain);
  });
  it("signature recovers the owner and the Safe accepts it", async () => {
    expect(recoverSigner(td, goodSig)).toBe(getAddress(owner.address));
    expect(await safeAcceptsSignature(provider, safeAddress, msg, goodSig)).toEqual({ accepted: true });
  });
  it("typed data carries exactly the expected domain fields and primary type", () => {
    expect(Object.keys(td.domain).sort()).toEqual(["chainId", "verifyingContract"]);
    expect(td.primaryType).toBe("SafeTx");
    expect(td.types.SafeTx.map((f) => f.name)).toEqual([
      "to", "value", "data", "operation", "safeTxGas", "baseGas", "gasPrice", "gasToken", "refundReceiver", "nonce",
    ]);
  });
});

/** A negative case passes only if BOTH off-chain recovery and the on-chain Safe reject the signature. */
async function expectRejected(badSig: string, badTd: SafeTypedData) {
  const recovered = recoverSigner(badTd, badSig); // signer of the (wrong) typed data
  const onchain = await safeAcceptsSignature(provider, safeAddress, msg, badSig);
  expect(onchain.accepted).toBe(false);
  expect(onchain.reason).toMatch(/GS02[6]/); // Safe: invalid owner signature, not some unrelated failure
  // Off-chain: re-deriving against the CORRECT typed data must not yield the owner
  let recoveredAgainstCorrect: string | null;
  try { recoveredAgainstCorrect = recoverSigner(td, badSig); } catch { recoveredAgainstCorrect = null; }
  expect(recoveredAgainstCorrect).not.toBe(getAddress(owner.address));
  return { recovered, onchain };
}

describe("TEST-005/013 EIP-712 negative cases", () => {
  it("N1 wrong chain id is rejected", async () => {
    const bad = buildSafeTypedData({ chainId: 137n, verifyingContract: safeAddress }, msg);
    const r = await expectRejected(await signTypedDataWith(owner, bad), bad);
    expect(r.recovered).toBe(getAddress(owner.address)); // valid for its own (wrong) domain only
  });
  it("N2 signature made for a different Safe (same owners) is rejected", async () => {
    const bad = buildSafeTypedData({ chainId, verifyingContract: otherAddress }, msg);
    await expectRejected(await signTypedDataWith(owner, bad), bad);
    // and the other Safe really is a distinct domain with its own valid signature
    const otherMsg = { ...msg, nonce: await safeView(provider, otherAddress).nonce() };
    expect(otherAddress).not.toBe(safeAddress);
    const ok = await safeAcceptsSignature(provider, otherAddress, otherMsg, await signTypedDataWith(owner, buildSafeTypedData({ chainId, verifyingContract: otherAddress }, otherMsg)));
    expect(ok.accepted).toBe(true);
    void other;
  });
  it("N3 wrong verifying contract (token address) is rejected", async () => {
    const bad = buildSafeTypedData({ chainId, verifyingContract: tokenAddress }, msg);
    await expectRejected(await signTypedDataWith(owner, bad), bad);
  });
  it("N4 wrong primary type / type name is rejected", async () => {
    const renamed = { SafeTransaction: (td.types as any).SafeTx };
    const bad = buildSafeTypedData(td.domain, msg, { types: renamed, primaryType: "SafeTransaction" });
    expect(digestOf(bad)).not.toBe(digestOf(td));
    await expectRejected(await signTypedDataWith(owner, bad), bad);
  });
  it("N4b changed field order/type in the struct is rejected", async () => {
    const swapped = { SafeTx: [...(td.types as any).SafeTx].reverse() };
    const bad = buildSafeTypedData(td.domain, msg, { types: swapped });
    expect(digestOf(bad)).not.toBe(digestOf(td));
    await expectRejected(await signTypedDataWith(owner, bad), bad);
  });
  it("N5 data modified after signing (recipient / amount) is rejected", async () => {
    // signature was produced for `msg`; present it for a tampered transaction
    const tamperedTx = await proposeErc20Transfer(safe, tokenAddress, "0x00000000000000000000000000000000000BAD01", 5_000_000n);
    const tampered = messageFromTx(tamperedTx);
    expect((await safeAcceptsSignature(provider, safeAddress, tampered, goodSig)).accepted).toBe(false);
    const biggerTx = await proposeErc20Transfer(safe, tokenAddress, recipient, 5_000_001n);
    expect((await safeAcceptsSignature(provider, safeAddress, messageFromTx(biggerTx), goodSig)).accepted).toBe(false);
    // control: untouched message still accepted
    expect((await safeAcceptsSignature(provider, safeAddress, msg, goodSig)).accepted).toBe(true);
  });
  it("N6 incorrect nonce is rejected", async () => {
    const wrongNonce = { ...msg, nonce: BigInt(msg.nonce) + 1n };
    const sig = await signTypedDataWith(owner, buildSafeTypedData(td.domain, wrongNonce));
    expect((await safeAcceptsSignature(provider, safeAddress, msg, sig)).accepted).toBe(false); // vs expected nonce
    expect((await safeAcceptsSignature(provider, safeAddress, wrongNonce, sig)).accepted).toBe(true); // valid only for a FUTURE nonce
    expect(BigInt(await safeView(provider, safeAddress).nonce())).toBe(BigInt(msg.nonce)); // Safe's current nonce unchanged
  });
  it("N7 non-owner signature over the correct digest is rejected", async () => {
    const outsider = newLabWallet();
    const sig = await signTypedDataWith(outsider, td);
    expect(recoverSigner(td, sig)).toBe(getAddress(outsider.address));
    expect((await safeAcceptsSignature(provider, safeAddress, msg, sig)).accepted).toBe(false);
  });
  it("N8 tampered signature bytes are rejected", async () => {
    const s = Signature.from(goodSig);
    const flipped = Signature.from({ r: s.r, s: s.s, v: s.v === 27 ? 28 : 27 }).serialized;
    expect((await safeAcceptsSignature(provider, safeAddress, msg, flipped)).accepted).toBe(false);
  });
});

describe("ERC-20 Permit is a DIFFERENT EIP-712 signature from SafeTx", () => {
  const permitTypes = {
    Permit: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
      { name: "value", type: "uint256" },
      { name: "nonce", type: "uint256" },
      { name: "deadline", type: "uint256" },
    ],
  };
  it("permit domain/type differ from SafeTx and the permit works on the token only", async () => {
    const holder = newLabWallet().connect(provider) as Wallet;
    await fundLocal(provider, holder.address);
    const d = await token.eip712Domain();
    const domain = { name: d.name, version: d.version, chainId: d.chainId, verifyingContract: d.verifyingContract };
    expect(Object.keys(domain)).not.toEqual(Object.keys(td.domain)); // name/version present only for permit
    const spender = recipient;
    const deadline = BigInt(Math.floor(Date.now() / 1000)) + 3600n;
    const value = 1_000_000n;
    const message = { owner: holder.address, spender, value, nonce: await token.nonces(holder.address), deadline };
    const sig = Signature.from(await holder.signTypedData(domain, permitTypes, message));
    // permit signature must not be accepted as an owner's SafeTx signature
    expect((await safeAcceptsSignature(provider, safeAddress, msg, sig.serialized)).accepted).toBe(false);
    await (await token.connect(holder).permit(holder.address, spender, value, deadline, sig.v, sig.r, sig.s)).wait();
    expect(await token.allowance(holder.address, spender)).toBe(value);
    // replay of the same permit fails (nonce consumed)
    await expect(token.connect(holder).permit.staticCall(holder.address, spender, value, deadline, sig.v, sig.r, sig.s)).rejects.toThrow();
  });
  it("a SafeTx signature is not valid as a permit", async () => {
    const holder = newLabWallet().connect(provider) as Wallet;
    const s = Signature.from(goodSig);
    const deadline = BigInt(Math.floor(Date.now() / 1000)) + 3600n;
    await expect(token.permit.staticCall(holder.address, recipient, 1n, deadline, s.v, s.r, s.s)).rejects.toThrow();
  });
});
