import type { Wallet } from "ethers";
import {
  type DeviceInfo, type HardwareSigner, type SignOptions, type SignatureResult, type SignerCapabilities, type TypedDataPayload,
  requireExpectedAddress, verifySignerOrThrow,
} from "./types.js";

/**
 * Cryptographic lab signer backed by an ethers Wallet. It is NOT a hardware device: results carry
 * isHardware=false and must never be recorded as hardware validation.
 */
export class SoftwareLabSigner implements HardwareSigner {
  readonly kind = "software-lab" as const;
  readonly capabilities: SignerCapabilities = {
    fullEip712: "yes", hashOnlyFallback: "no", airGapped: false,
    mustVerifyOnDevice: ["n/a: software signer shows nothing to a human"],
  };
  constructor(private wallet: Wallet) {}

  async getDeviceInfo(): Promise<DeviceInfo> {
    return { kind: this.kind, model: null, firmware: null, appVersion: null, transport: "in-process", isHardware: false, notes: ["Software lab wallet. NOT a hardware validation."] };
  }
  async getAddress(): Promise<string> {
    return this.wallet.address;
  }
  async signTypedData(p: TypedDataPayload, opts: SignOptions): Promise<SignatureResult> {
    const expected = requireExpectedAddress(this.kind, opts);
    const signature = await this.wallet.signTypedData(p.domain as never, p.types, p.message);
    const signer = verifySignerOrThrow(p, signature, expected);
    return { signature, signer, kind: this.kind, isHardware: false, viaBlindHash: false };
  }
}
