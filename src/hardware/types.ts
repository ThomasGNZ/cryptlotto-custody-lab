import { TypedDataEncoder, getAddress, verifyTypedData } from "ethers";

export type SignerKind = "software-lab" | "ledger" | "trezor" | "keystone";

export interface DeviceInfo {
  kind: SignerKind;
  /** Reported by the device/vendor SDK; null when unknown. Never filled with guesses. */
  model: string | null;
  firmware: string | null;
  appVersion: string | null;
  transport: string | null;
  isHardware: boolean;
  notes: string[];
}

/** EIP-712 payload WITHOUT the EIP712Domain entry in `types` (ethers convention). */
export interface TypedDataPayload {
  domain: Record<string, string | number | bigint>;
  types: Record<string, { name: string; type: string }[]>;
  primaryType: string;
  message: Record<string, unknown>;
}

export interface SignOptions {
  /**
   * REQUIRED. The Safe owner address this signature must come from (taken from the Safe's on-chain owner list, never
   * from the device). The signature is rejected unless it recovers to it; a device cannot vouch for its own address.
   */
  expectedAddress: string;
  derivationPath?: string;
  /** Allow falling back to hash-only signing (device cannot show the contents). Default false. */
  allowBlindHash?: boolean;
}

export interface SignatureResult {
  /** 65-byte r||s||v hex. */
  signature: string;
  signer: string;
  kind: SignerKind;
  isHardware: boolean;
  /** true when the device only saw digests (domain hash + struct hash), not readable fields. */
  viaBlindHash: boolean;
}

export interface SignerCapabilities {
  /** Full EIP-712 (readable fields) path available in the vendor API. */
  fullEip712: "yes" | "unverified" | "no";
  hashOnlyFallback: "yes" | "unverified" | "no";
  airGapped: boolean;
  /** Human-readable pointer to what must be confirmed on a real device. */
  mustVerifyOnDevice: string[];
}

export interface HardwareSigner {
  readonly kind: SignerKind;
  readonly capabilities: SignerCapabilities;
  getDeviceInfo(): Promise<DeviceInfo>;
  getAddress(derivationPath?: string): Promise<string>;
  signTypedData(payload: TypedDataPayload, opts?: SignOptions): Promise<SignatureResult>;
}

export const DEFAULT_PATH = "m/44'/60'/0'/0/0";

export class HardwareUnavailableError extends Error {
  constructor(kind: SignerKind, detail = "no device/client connected") {
    super(`[HARDWARE] ${kind}: ${detail}. No result is simulated.`);
    this.name = "HardwareUnavailableError";
  }
}
export class MissingExpectedAddressError extends Error {
  constructor(kind: SignerKind) {
    super(`[HARDWARE] ${kind}: expectedAddress (the Safe owner address) is required; refusing to trust the device-reported address`);
    this.name = "MissingExpectedAddressError";
  }
}
/** Throws unless a syntactically valid expected owner address was supplied. */
export function requireExpectedAddress(kind: SignerKind, opts: Partial<SignOptions> | undefined): string {
  if (!opts?.expectedAddress) throw new MissingExpectedAddressError(kind);
  try { return getAddress(opts.expectedAddress); } catch { throw new MissingExpectedAddressError(kind); }
}

export class UserRejectedError extends Error {
  constructor(kind: SignerKind) {
    super(`[HARDWARE] ${kind}: user rejected on device`);
    this.name = "UserRejectedError";
  }
}
export class BlindSigningRefusedError extends Error {
  constructor(kind: SignerKind) {
    super(`[HARDWARE] ${kind}: only hash-only signing is available and allowBlindHash is false`);
    this.name = "BlindSigningRefusedError";
  }
}
export class SignatureMismatchError extends Error {
  constructor(expected: string, got: string) {
    super(`[HARDWARE] signature recovers to ${got}, expected ${expected}`);
    this.name = "SignatureMismatchError";
  }
}

/** Builds the `EIP712Domain` type from the domain's present fields, in canonical order. */
export function domainTypeFor(domain: Record<string, unknown>) {
  const all = [
    { name: "name", type: "string" },
    { name: "version", type: "string" },
    { name: "chainId", type: "uint256" },
    { name: "verifyingContract", type: "address" },
    { name: "salt", type: "bytes32" },
  ];
  return all.filter((f) => f.name in domain);
}

/** domainSeparator and hashStruct(message) as 0x-hex, for hash-only device flows. */
export function hashesOf(p: TypedDataPayload) {
  return {
    domainSeparator: TypedDataEncoder.hashDomain(p.domain as never),
    messageHash: TypedDataEncoder.from(p.types).hash(p.message),
  };
}

export function assembleSignature(r: string, s: string, v: number): string {
  const strip = (x: string) => (x.startsWith("0x") ? x.slice(2) : x).padStart(64, "0");
  const vv = v < 27 ? v + 27 : v;
  return "0x" + strip(r) + strip(s) + vv.toString(16).padStart(2, "0");
}

/** Every device signature must pass through this: recovered signer == expected, whatever the vendor says. */
export function verifySignerOrThrow(p: TypedDataPayload, signature: string, expected: string): string {
  const got = getAddress(verifyTypedData(p.domain as never, p.types, p.message, signature));
  if (got !== getAddress(expected)) throw new SignatureMismatchError(getAddress(expected), got);
  return got;
}
