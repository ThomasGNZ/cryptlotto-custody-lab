import { getAddress } from "ethers";
import type { HardwareSigner, SignatureResult, TypedDataPayload } from "./types.js";
import { verifySignerOrThrow } from "./types.js";

export class OwnerMismatchError extends Error {
  constructor(message: string) {
    super(`[HARDWARE OWNER] ${message}`);
    this.name = "OwnerMismatchError";
  }
}

export interface OwnerBinding {
  /** The Safe owner this device is supposed to represent (from the Safe's ON-CHAIN owner list or the reviewed manifest). */
  expectedOwner: string;
  /** Owners currently stored in the Safe contract (read on-chain, never from the device). */
  safeOwners: string[];
  derivationPath?: string;
}

/**
 * Establishes, BEFORE anything is signed, that the connected device really is the expected Safe owner:
 *  1. the expected owner is one of the Safe's on-chain owners;
 *  2. the address the device derives at the path equals the expected owner.
 * A device that merely signs consistently with whatever address it reports does NOT pass this by itself.
 */
export async function assertDeviceMatchesOwner(device: HardwareSigner, b: OwnerBinding): Promise<string> {
  let expected: string;
  try { expected = getAddress(b.expectedOwner); } catch { throw new OwnerMismatchError("expectedOwner is not a valid address"); }
  const owners = b.safeOwners.map(getAddress);
  if (!owners.includes(expected)) throw new OwnerMismatchError(`${expected} is not an owner of the Safe`);
  const reported = getAddress(await device.getAddress(b.derivationPath));
  if (reported !== expected) throw new OwnerMismatchError(`device derives ${reported} at the given path, expected owner ${expected}`);
  return expected;
}

/**
 * Signs a SafeTx typed-data payload with a device bound to a Safe owner: binding check first, then the signature, then
 * the recovered signer must be BOTH the expected owner and a current Safe owner (never merely "the device's address").
 */
export async function signAsBoundOwner(device: HardwareSigner, payload: TypedDataPayload, b: OwnerBinding, opts: { allowBlindHash?: boolean } = {}): Promise<SignatureResult> {
  const expected = await assertDeviceMatchesOwner(device, b);
  const res = await device.signTypedData(payload, { expectedAddress: expected, derivationPath: b.derivationPath, allowBlindHash: opts.allowBlindHash });
  const recovered = verifySignerOrThrow(payload, res.signature, expected); // independent recovery, not the device's claim
  if (!b.safeOwners.map(getAddress).includes(recovered)) throw new OwnerMismatchError(`recovered signer ${recovered} is not a Safe owner`);
  return res;
}
