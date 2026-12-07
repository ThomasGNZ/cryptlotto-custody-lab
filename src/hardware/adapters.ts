/**
 * Vendor adapters. They take an INJECTED vendor client (dependency inversion) so that:
 *  - the lab installs no vendor/native SDK until a device is actually available;
 *  - without a client every method throws HardwareUnavailableError (nothing is simulated);
 *  - every returned signature is re-verified (recovered signer == expected) before being trusted.
 *
 * API provenance (static documentation/type review on 2026-12-07, NOT a device validation):
 *  - Ledger: the injected shape is the legacy @ledgerhq/hw-app-eth 7.14.0 snapshot. Current Ledger docs migrate to DMK's
 *    observable-based signTypedData API; adapt and pin that SDK before a real integration.
 *  - Keystone: @keystonehq/bc-ur-registry-eth 0.23.2 types were checked; vendor docs confirm EIP-712 JSON via UR QR.
 *  - Trezor: Connect v10 docs confirm ethereumSignTypedData(path, data, metamask_v4_compat). The local response model is
 *    still not compiled against an installed, pinned SDK. None of these checks prove model/firmware or display behavior.
 */
import {
  DEFAULT_PATH, BlindSigningRefusedError, HardwareUnavailableError, UserRejectedError,
  assembleSignature, domainTypeFor, hashesOf, requireExpectedAddress, verifySignerOrThrow,
  type DeviceInfo, type HardwareSigner, type SignOptions, type SignatureResult, type SignerCapabilities, type SignerKind, type TypedDataPayload,
} from "./types.js";

const noMPrefix = (p: string) => p.replace(/^m\//, "");

/* ------------------------------------------------------------------ Ledger */

/** Structural subset of @ledgerhq/hw-app-eth `Eth` (verified signatures). */
export interface LedgerEthClient {
  getAddress(path: string, display?: boolean): Promise<{ publicKey: string; address: string }>;
  getAppConfiguration(): Promise<{ version: string; arbitraryDataEnabled: number }>;
  signEIP712Message(
    path: string,
    jsonMessage: { domain: Record<string, unknown>; types: Record<string, { name: string; type: string }[]>; primaryType: string; message: Record<string, unknown> },
    fullImplem?: boolean,
  ): Promise<{ v: number; s: string; r: string }>;
  signEIP712HashedMessage(path: string, domainSeparatorHex: string, hashStructMessageHex: string): Promise<{ v: number; s: string; r: string }>;
}

export class LedgerAdapter implements HardwareSigner {
  readonly kind = "ledger" as const;
  readonly capabilities: SignerCapabilities = {
    fullEip712: "yes", hashOnlyFallback: "yes", airGapped: false,
    mustVerifyOnDevice: [
      "Which SafeTx fields the Ledger Flex displays (to, value, data, operation, nonce, safeTxGas...) vs only hashes",
      "Whether clear signing is shown for Safe typed data on the installed Ethereum app version",
      "Behaviour when the app falls back to hash-only (signEIP712HashedMessage)",
    ],
  };
  constructor(private client?: LedgerEthClient, private transportName: string | null = null) {}

  private c(): LedgerEthClient {
    if (!this.client) throw new HardwareUnavailableError(this.kind);
    return this.client;
  }
  async getDeviceInfo(): Promise<DeviceInfo> {
    const cfg = await this.c().getAppConfiguration();
    return {
      kind: this.kind, model: null /* not exposed by hw-app-eth; read from the transport/device layer */, firmware: null,
      appVersion: cfg.version, transport: this.transportName, isHardware: true,
      notes: [`arbitraryDataEnabled=${cfg.arbitraryDataEnabled}`],
    };
  }
  async getAddress(path = DEFAULT_PATH): Promise<string> {
    return (await this.c().getAddress(noMPrefix(path), false)).address;
  }
  async signTypedData(p: TypedDataPayload, opts: SignOptions): Promise<SignatureResult> {
    const expected = requireExpectedAddress(this.kind, opts);
    const path = noMPrefix(opts.derivationPath ?? DEFAULT_PATH);
    let viaBlindHash = false;
    let res: { v: number; s: string; r: string };
    try {
      res = await this.c().signEIP712Message(path, {
        domain: p.domain, types: { EIP712Domain: domainTypeFor(p.domain), ...p.types }, primaryType: p.primaryType, message: p.message,
      });
    } catch (e) {
      if (isUserRejection(e)) throw new UserRejectedError(this.kind);
      // Hash-only is a downgrade: only for an explicit "full EIP-712 unsupported" answer, never for transport/lock/timeout
      // errors (those are rethrown unchanged), and only when explicitly allowed.
      if (!isUnsupported(e)) throw e;
      if (!opts.allowBlindHash) throw new BlindSigningRefusedError(this.kind);
      const h = hashesOf(p);
      res = await this.c().signEIP712HashedMessage(path, h.domainSeparator.slice(2), h.messageHash.slice(2));
      viaBlindHash = true;
    }
    const signature = assembleSignature(res.r, res.s, res.v);
    return { signature, signer: verifySignerOrThrow(p, signature, expected), kind: this.kind, isHardware: true, viaBlindHash };
  }
}

/* ------------------------------------------------------------------ Trezor */

/** Local injected-client model; confirm response types against a pinned @trezor/connect package before integration. */
export type TrezorResult<T> = { success: true; payload: T } | { success: false; payload: { error: string; code?: string } };
export interface TrezorConnectClient {
  ethereumGetAddress(p: { path: string; showOnTrezor?: boolean }): Promise<TrezorResult<{ address: string }>>;
  ethereumSignTypedData(p: {
    path: string;
    data: { types: Record<string, { name: string; type: string }[]>; primaryType: string; domain: Record<string, unknown>; message: Record<string, unknown> };
    metamask_v4_compat: boolean;
  }): Promise<TrezorResult<{ address: string; signature: string }>>;
  /** Optional device features accessor, if exposed by the integration layer. */
  getFeatures?(): Promise<TrezorResult<{ model?: string; major_version?: number; minor_version?: number; patch_version?: number }>>;
}

export class TrezorAdapter implements HardwareSigner {
  readonly kind = "trezor" as const;
  readonly capabilities: SignerCapabilities = {
    fullEip712: "unverified", hashOnlyFallback: "unverified", airGapped: false,
    mustVerifyOnDevice: [
      "Safe 5 vs Safe 7: which typed-data fields are shown on screen for SafeTx",
      "Whether metamask_v4_compat=true is correct for Safe's SafeTx (plain EIP-712 v4) and what the firmware renders",
      "Firmware version/behaviour for nested/bytes fields (SafeTx.data)",
    ],
  };
  constructor(private client?: TrezorConnectClient) {}

  private c(): TrezorConnectClient {
    if (!this.client) throw new HardwareUnavailableError(this.kind);
    return this.client;
  }
  async getDeviceInfo(): Promise<DeviceInfo> {
    const f = this.c().getFeatures ? await this.c().getFeatures!() : null;
    const ok = f && f.success ? f.payload : null;
    return {
      kind: this.kind, model: ok?.model ?? null,
      firmware: ok && ok.major_version != null ? `${ok.major_version}.${ok.minor_version}.${ok.patch_version}` : null,
      appVersion: null, transport: "trezor-connect", isHardware: true, notes: ok ? [] : ["features not exposed by the injected client"],
    };
  }
  async getAddress(path = DEFAULT_PATH): Promise<string> {
    const r = await this.c().ethereumGetAddress({ path, showOnTrezor: false });
    if (!r.success) throw trezorError(r.payload);
    return r.payload.address;
  }
  async signTypedData(p: TypedDataPayload, opts: SignOptions): Promise<SignatureResult> {
    const expected = requireExpectedAddress(this.kind, opts);
    const path = opts.derivationPath ?? DEFAULT_PATH;
    const r = await this.c().ethereumSignTypedData({
      path, metamask_v4_compat: true,
      data: { types: { EIP712Domain: domainTypeFor(p.domain), ...p.types }, primaryType: p.primaryType, domain: p.domain, message: p.message },
    });
    if (!r.success) throw trezorError(r.payload);
    const signature = r.payload.signature.startsWith("0x") ? r.payload.signature : "0x" + r.payload.signature;
    return { signature, signer: verifySignerOrThrow(p, signature, expected), kind: this.kind, isHardware: true, viaBlindHash: false };
  }
}
function trezorError(p: { error: string; code?: string }) {
  return /cancel|reject|denied/i.test(`${p.code ?? ""} ${p.error}`) ? new UserRejectedError("trezor") : new Error(`[HARDWARE] trezor: ${p.error}`);
}

/* ---------------------------------------------------------------- Keystone */

/**
 * Keystone is air-gapped (QR). The bridge, implemented at integration time with @keystonehq/bc-ur-registry-eth, must:
 *   1. build `EthSignRequest.constructETHRequest(Buffer.from(json), DataType.typedData, path, xfp, uuid, chainId, address, origin)`
 *   2. show it as an animated UR QR and scan the device's reply
 *   3. decode `ETHSignature.fromCBOR(...).getSignature()` (+ `getRequestId()`)
 */
export interface KeystoneQrBridge {
  getAccount(path: string): Promise<{ address: string; xfp: string }>;
  requestTypedDataSignature(req: {
    requestId: string; path: string; xfp: string; address: string; chainId: number; signDataJson: string;
  }): Promise<{ requestId: string; signatureHex: string }>;
  deviceInfo?(): Promise<{ model?: string; firmware?: string }>;
}

export class KeystoneAdapter implements HardwareSigner {
  readonly kind = "keystone" as const;
  readonly capabilities: SignerCapabilities = {
    fullEip712: "unverified", hashOnlyFallback: "unverified", airGapped: true,
    mustVerifyOnDevice: [
      "Whether Keystone 3 Pro renders SafeTx typed data fields or only a digest",
      "Exact signData encoding expected for DataType.typedData (JSON of the typed data) and v value convention",
      "QR payload size/frame count for batch (MultiSend) transactions",
    ],
  };
  constructor(private bridge?: KeystoneQrBridge) {}

  private b(): KeystoneQrBridge {
    if (!this.bridge) throw new HardwareUnavailableError(this.kind);
    return this.bridge;
  }
  async getDeviceInfo(): Promise<DeviceInfo> {
    const i = this.b().deviceInfo ? await this.b().deviceInfo!() : {};
    return { kind: this.kind, model: i.model ?? null, firmware: i.firmware ?? null, appVersion: null, transport: "QR (UR), air-gapped", isHardware: true, notes: [] };
  }
  async getAddress(path = DEFAULT_PATH): Promise<string> {
    return (await this.b().getAccount(path)).address;
  }
  async signTypedData(p: TypedDataPayload, opts: SignOptions): Promise<SignatureResult> {
    const expected = requireExpectedAddress(this.kind, opts);
    const path = opts.derivationPath ?? DEFAULT_PATH;
    const acct = await this.b().getAccount(path);
    const requestId = cryptoRandomId();
    const chainId = Number(p.domain.chainId);
    const signDataJson = JSON.stringify({ types: { EIP712Domain: domainTypeFor(p.domain), ...p.types }, primaryType: p.primaryType, domain: p.domain, message: p.message }, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
    const res = await this.b().requestTypedDataSignature({ requestId, path, xfp: acct.xfp, address: expected, chainId, signDataJson });
    if (res.requestId !== requestId) throw new Error("[HARDWARE] keystone: response requestId does not match the request");
    const signature = res.signatureHex.startsWith("0x") ? res.signatureHex : "0x" + res.signatureHex;
    return { signature, signer: verifySignerOrThrow(p, signature, expected), kind: this.kind, isHardware: true, viaBlindHash: false };
  }
}

function cryptoRandomId(): string {
  return globalThis.crypto.randomUUID();
}
/** Ledger status words / messages meaning "this instruction or typed-data mode is not supported by the app/device". */
function isUnsupported(e: unknown): boolean {
  const m = e as { statusCode?: number; message?: string };
  return [0x6d00, 0x6e00, 0x6e01, 0x6a80, 0x6b00].includes(m?.statusCode ?? -1) || /not supported|unsupported|not compatible|INS_NOT_SUPPORTED|CLA_NOT_SUPPORTED/i.test(m?.message ?? "");
}
function isUserRejection(e: unknown): boolean {
  const m = e as { statusCode?: number; name?: string; message?: string };
  return m?.statusCode === 0x6985 || /denied|reject|0x6985/i.test(`${m?.name ?? ""} ${m?.message ?? ""}`);
}

/* ----------------------------------------------------------------- Factory */

/** Placeholder for a device kind with no injected client: every call throws; nothing is simulated. */
export class UnavailableSigner implements HardwareSigner {
  readonly capabilities: SignerCapabilities = { fullEip712: "unverified", hashOnlyFallback: "unverified", airGapped: false, mustVerifyOnDevice: ["device not connected"] };
  constructor(readonly kind: SignerKind) {}
  async getDeviceInfo(): Promise<DeviceInfo> { throw new HardwareUnavailableError(this.kind); }
  async getAddress(): Promise<string> { throw new HardwareUnavailableError(this.kind); }
  async signTypedData(): Promise<SignatureResult> { throw new HardwareUnavailableError(this.kind); }
}

export function createHardwareSigner(kind: "ledger" | "trezor" | "keystone", client?: unknown): HardwareSigner {
  if (!client) return new UnavailableSigner(kind);
  if (kind === "ledger") return new LedgerAdapter(client as LedgerEthClient);
  if (kind === "trezor") return new TrezorAdapter(client as TrezorConnectClient);
  return new KeystoneAdapter(client as KeystoneQrBridge);
}
