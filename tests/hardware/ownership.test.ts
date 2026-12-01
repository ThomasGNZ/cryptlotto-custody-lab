/** PLUMBING tests with software-backed fakes: they say NOTHING about any real device (all hardware checks stay NOT TESTED). */
import { describe, it, expect } from "vitest";
import { getAddress, type Wallet } from "ethers";
import { newLabWallet } from "../../src/safe/labSafe.js";
import { SoftwareLabSigner } from "../../src/hardware/softwareLabSigner.js";
import { LedgerAdapter, type LedgerEthClient } from "../../src/hardware/adapters.js";
import { OwnerMismatchError, assertDeviceMatchesOwner, signAsBoundOwner } from "../../src/hardware/ownership.js";
import { SignatureMismatchError, type TypedDataPayload } from "../../src/hardware/types.js";
import { buildMatrix } from "../../src/hardware/matrix.js";

const payload: TypedDataPayload = {
  domain: { chainId: 80002n, verifyingContract: "0x00000000000000000000000000000000000000aa" },
  types: { SafeTx: [{ name: "to", type: "address" }, { name: "nonce", type: "uint256" }] },
  primaryType: "SafeTx",
  message: { to: "0x00000000000000000000000000000000000000bb", nonce: 0n },
};
const split = (sig: string) => ({ r: sig.slice(2, 66), s: sig.slice(66, 130), v: parseInt(sig.slice(130, 132), 16) });

/** A "device" whose reported address and signing key are consistent with EACH OTHER (the attack case). */
function selfConsistentDevice(w: Wallet): LedgerAdapter {
  const client: LedgerEthClient = {
    async getAddress() { return { address: w.address, publicKey: "0x" }; },
    async getAppConfiguration() { return { version: "x", arbitraryDataEnabled: 0 }; },
    async signEIP712Message(_p, msg) { const { EIP712Domain, ...types } = msg.types; void EIP712Domain; return split(await w.signTypedData(msg.domain as never, types, msg.message)); },
    async signEIP712HashedMessage() { throw new Error("n/a"); },
  };
  return new LedgerAdapter(client);
}

describe("device-to-owner binding (R-03)", () => {
  const owners = Array.from({ length: 5 }, () => newLabWallet());
  const safeOwners = owners.map((o) => o.address);

  it("a device that derives the expected owner address, with that owner on the Safe, signs", async () => {
    const dev = selfConsistentDevice(owners[2]);
    const res = await signAsBoundOwner(dev, payload, { expectedOwner: owners[2].address, safeOwners });
    expect(getAddress(res.signer)).toBe(getAddress(owners[2].address));
  });

  it("a self-consistent device for the WRONG key is refused even though its signature matches its own reported address", async () => {
    const impostor = newLabWallet();                 // not an owner
    const dev = selfConsistentDevice(impostor);
    // the device would happily sign for the address it reports...
    await expect(new SoftwareLabSigner(impostor).signTypedData(payload, { expectedAddress: impostor.address })).resolves.toBeDefined();
    // ...but binding to the expected owner rejects it before and after signing
    await expect(assertDeviceMatchesOwner(dev, { expectedOwner: owners[0].address, safeOwners })).rejects.toThrow(OwnerMismatchError);
    await expect(signAsBoundOwner(dev, payload, { expectedOwner: owners[0].address, safeOwners })).rejects.toThrow(OwnerMismatchError);
    await expect(dev.signTypedData(payload, { expectedAddress: owners[0].address })).rejects.toThrow(SignatureMismatchError);
  });

  it("an expected owner that is not on the Safe is refused (even if the device matches it)", async () => {
    const stranger = newLabWallet();
    await expect(assertDeviceMatchesOwner(selfConsistentDevice(stranger), { expectedOwner: stranger.address, safeOwners })).rejects.toThrow(/not an owner of the Safe/);
  });

  it("a removed owner (no longer in the on-chain list) is refused; case-insensitive addresses accepted; invalid address refused", async () => {
    const dev = selfConsistentDevice(owners[1]);
    const withoutOne = safeOwners.filter((a) => a !== owners[1].address);
    await expect(assertDeviceMatchesOwner(dev, { expectedOwner: owners[1].address, safeOwners: withoutOne })).rejects.toThrow(/not an owner/);
    await expect(assertDeviceMatchesOwner(dev, { expectedOwner: owners[1].address.toLowerCase(), safeOwners: safeOwners.map((a) => a.toLowerCase()) })).resolves.toBeDefined();
    await expect(assertDeviceMatchesOwner(dev, { expectedOwner: "0x123", safeOwners })).rejects.toThrow(/valid address/);
  });

  it("the derivation path reaches the device (a different path yields a different address and is refused)", async () => {
    const calls: string[] = [];
    const client: LedgerEthClient = {
      async getAddress(path) { calls.push(path); return { address: path.endsWith("/0") ? owners[0].address : owners[1].address, publicKey: "0x" }; },
      async getAppConfiguration() { return { version: "x", arbitraryDataEnabled: 0 }; },
      async signEIP712Message() { throw new Error("must not be reached"); },
      async signEIP712HashedMessage() { throw new Error("must not be reached"); },
    };
    const dev = new LedgerAdapter(client);
    await expect(assertDeviceMatchesOwner(dev, { expectedOwner: owners[0].address, safeOwners, derivationPath: "m/44'/60'/0'/0/0" })).resolves.toBeDefined();
    await expect(assertDeviceMatchesOwner(dev, { expectedOwner: owners[0].address, safeOwners, derivationPath: "m/44'/60'/0'/0/1" })).rejects.toThrow(/device derives/);
    expect(calls).toEqual(["44'/60'/0'/0/0", "44'/60'/0'/0/1"]);
  });

  it("none of this validates hardware: every physical check in the matrix is still NOT TESTED", () => {
    const m = buildMatrix();
    expect(m.every((e) => e.status === "NOT TESTED" && !e.hardware_validation)).toBe(true);
  });
});
