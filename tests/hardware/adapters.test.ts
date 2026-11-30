/**
 * PLUMBING tests only. The "vendor clients" below are fakes backed by a software wallet so we can check how the
 * adapters map calls and enforce safety rules. These results say NOTHING about any real device.
 */
import { describe, it, expect } from "vitest";
import { TypedDataEncoder, Wallet, getAddress } from "ethers";
import { newLabWallet } from "../../src/safe/labSafe.js";
import { SoftwareLabSigner } from "../../src/hardware/softwareLabSigner.js";
import {
  LedgerAdapter, TrezorAdapter, KeystoneAdapter, UnavailableSigner, createHardwareSigner,
  type LedgerEthClient, type TrezorConnectClient, type KeystoneQrBridge,
} from "../../src/hardware/adapters.js";
import {
  MissingExpectedAddressError, BlindSigningRefusedError, HardwareUnavailableError, SignatureMismatchError, UserRejectedError, type TypedDataPayload,
} from "../../src/hardware/types.js";

const payload: TypedDataPayload = {
  domain: { chainId: 80002n, verifyingContract: "0x00000000000000000000000000000000000000aa" },
  types: { SafeTx: [{ name: "to", type: "address" }, { name: "value", type: "uint256" }, { name: "nonce", type: "uint256" }] },
  primaryType: "SafeTx",
  message: { to: "0x00000000000000000000000000000000000000bb", value: 1n, nonce: 0n },
};

const split = (sig: string) => ({ r: sig.slice(2, 66), s: sig.slice(66, 130), v: parseInt(sig.slice(130, 132), 16) });

function fakeLedger(w: Wallet, opts: { failFull?: Error } = {}) {
  const calls: { fn: string; args: unknown[] }[] = [];
  const client: LedgerEthClient = {
    async getAddress(path) { calls.push({ fn: "getAddress", args: [path] }); return { address: w.address, publicKey: "0x" }; },
    async getAppConfiguration() { return { version: "0.0.0-fake", arbitraryDataEnabled: 0 }; },
    async signEIP712Message(path, msg) {
      calls.push({ fn: "signEIP712Message", args: [path, msg] });
      if (opts.failFull) throw opts.failFull;
      const { EIP712Domain, ...types } = msg.types;
      void EIP712Domain;
      return split(await w.signTypedData(msg.domain as never, types, msg.message));
    },
    async signEIP712HashedMessage(path, d, m) {
      calls.push({ fn: "signEIP712HashedMessage", args: [path, d, m] });
      const digest = TypedDataEncoder.hash(payload.domain as never, payload.types, payload.message);
      const sig = w.signingKey.sign(digest);
      return { r: sig.r.slice(2), s: sig.s.slice(2), v: sig.v };
    },
  };
  return { client, calls };
}

describe("hardware adapters (plumbing, fake vendor clients)", () => {
  it("software lab signer is explicitly NOT hardware", async () => {
    const w = newLabWallet();
    const s = new SoftwareLabSigner(w);
    const info = await s.getDeviceInfo();
    expect(info.isHardware).toBe(false);
    expect(info.notes.join()).toMatch(/NOT a hardware validation/);
    const r = await s.signTypedData(payload, { expectedAddress: w.address });
    expect(r.isHardware).toBe(false);
    expect(r.signer).toBe(w.address);
  });

  it("without a client, every adapter fails closed and simulates nothing", async () => {
    for (const k of ["ledger", "trezor", "keystone"] as const) {
      const s = createHardwareSigner(k);
      expect(s).toBeInstanceOf(UnavailableSigner);
      await expect(s.getDeviceInfo()).rejects.toThrow(HardwareUnavailableError);
      await expect(s.getAddress()).rejects.toThrow(HardwareUnavailableError);
      await expect(s.signTypedData(payload, { expectedAddress: "0x00000000000000000000000000000000000000aa" })).rejects.toThrow(HardwareUnavailableError);
    }
    await expect(new LedgerAdapter().getAddress()).rejects.toThrow(HardwareUnavailableError);
    await expect(new TrezorAdapter().getAddress()).rejects.toThrow(HardwareUnavailableError);
    await expect(new KeystoneAdapter().getAddress()).rejects.toThrow(HardwareUnavailableError);
  });

  it("ledger: strips m/, adds EIP712Domain, verifies recovered signer", async () => {
    const w = newLabWallet();
    const { client, calls } = fakeLedger(w);
    const r = await new LedgerAdapter(client).signTypedData(payload, { expectedAddress: w.address });
    expect(r.signer).toBe(w.address);
    const call = calls.find((c) => c.fn === "signEIP712Message")!;
    expect(call.args[0]).toBe("44'/60'/0'/0/0");
    expect(Object.keys((call.args[1] as any).types)).toContain("EIP712Domain");
    expect((call.args[1] as any).types.EIP712Domain.map((f: any) => f.name)).toEqual(["chainId", "verifyingContract"]);
    expect(r.viaBlindHash).toBe(false);
  });

  it("ledger: hash-only fallback is refused unless explicitly allowed, and is flagged when used", async () => {
    const w = newLabWallet();
    const { client } = fakeLedger(w, { failFull: new Error("unsupported") });
    await expect(new LedgerAdapter(client).signTypedData(payload, { expectedAddress: w.address })).rejects.toThrow(BlindSigningRefusedError);
    const r = await new LedgerAdapter(client).signTypedData(payload, { allowBlindHash: true, expectedAddress: w.address });
    expect(r.viaBlindHash).toBe(true);
    expect(r.signer).toBe(w.address);
  });

  it("ledger: user rejection is not retried as blind-hash", async () => {
    const w = newLabWallet();
    const { client, calls } = fakeLedger(w, { failFull: Object.assign(new Error("denied by the user"), { statusCode: 0x6985 }) });
    await expect(new LedgerAdapter(client).signTypedData(payload, { allowBlindHash: true, expectedAddress: w.address })).rejects.toThrow(UserRejectedError);
    expect(calls.some((c) => c.fn === "signEIP712HashedMessage")).toBe(false);
  });

  it("a signature from the wrong key is rejected even if the vendor client 'succeeds'", async () => {
    const wrong = newLabWallet();
    const { client } = fakeLedger(wrong);
    await expect(
      new LedgerAdapter(client).signTypedData(payload, { expectedAddress: newLabWallet().address }),
    ).rejects.toThrow(SignatureMismatchError);
  });

  it("trezor: maps result envelope; failures and rejections surface; signer verified", async () => {
    const w = newLabWallet();
    const ok: TrezorConnectClient = {
      async ethereumGetAddress() { return { success: true, payload: { address: w.address } }; },
      async ethereumSignTypedData(p) {
        const { EIP712Domain, ...types } = p.data.types; void EIP712Domain;
        expect(p.metamask_v4_compat).toBe(true);
        return { success: true, payload: { address: w.address, signature: (await w.signTypedData(p.data.domain as never, types, p.data.message)).slice(2) } };
      },
    };
    const r = await new TrezorAdapter(ok).signTypedData(payload, { expectedAddress: w.address });
    expect(r.signer).toBe(w.address);
    const rejected: TrezorConnectClient = { ...ok, async ethereumSignTypedData() { return { success: false, payload: { error: "Cancelled", code: "Failure_ActionCancelled" } }; } };
    await expect(new TrezorAdapter(rejected).signTypedData(payload, { expectedAddress: w.address })).rejects.toThrow(UserRejectedError);
  });

  it("keystone: request/response ids must match; signature verified", async () => {
    const w = newLabWallet();
    const mk = (mutateId: boolean): KeystoneQrBridge => ({
      async getAccount() { return { address: w.address, xfp: "F23F9FD2" }; },
      async requestTypedDataSignature(req) {
        expect(req.chainId).toBe(80002);
        expect(JSON.parse(req.signDataJson).types.EIP712Domain).toBeDefined();
        return { requestId: mutateId ? "other" : req.requestId, signatureHex: await w.signTypedData(payload.domain as never, payload.types, payload.message) };
      },
    });
    expect((await new KeystoneAdapter(mk(false)).signTypedData(payload, { expectedAddress: w.address })).signer).toBe(w.address);
    await expect(new KeystoneAdapter(mk(true)).signTypedData(payload, { expectedAddress: w.address })).rejects.toThrow(/requestId/);
    expect(getAddress(w.address)).toBe(w.address);
  });

  it("expectedAddress is REQUIRED: no adapter trusts the address reported by the device itself", async () => {
    const w = newLabWallet();
    const { client } = fakeLedger(w);
    const trezor: TrezorConnectClient = {
      async ethereumGetAddress() { return { success: true, payload: { address: w.address } }; },
      async ethereumSignTypedData() { throw new Error("must not be reached"); },
    };
    const ks: KeystoneQrBridge = {
      async getAccount() { return { address: w.address, xfp: "F23F9FD2" }; },
      async requestTypedDataSignature() { throw new Error("must not be reached"); },
    };
    for (const s of [new LedgerAdapter(client), new TrezorAdapter(trezor), new KeystoneAdapter(ks), new SoftwareLabSigner(w)]) {
      await expect((s as any).signTypedData(payload), s.kind).rejects.toThrow(MissingExpectedAddressError);
      await expect((s as any).signTypedData(payload, {}), s.kind).rejects.toThrow(MissingExpectedAddressError);
      await expect((s as any).signTypedData(payload, { expectedAddress: "not-an-address" }), s.kind).rejects.toThrow(MissingExpectedAddressError);
    }
  });
});
