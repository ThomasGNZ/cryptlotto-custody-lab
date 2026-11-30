import { Contract, TypedDataEncoder, getAddress, verifyTypedData, type JsonRpcProvider, type Wallet } from "ethers";
import type { SafeTransaction } from "@safe-global/types-kit";
import { SAFE_TX_TYPES } from "../safe/proposal.js";

/** Safe v1.4.1 domain has ONLY chainId + verifyingContract (no name/version). */
export interface SafeDomain {
  chainId: bigint;
  verifyingContract: string;
}

export type SafeTxMessage = {
  to: string;
  value: string | bigint;
  data: string;
  operation: number;
  safeTxGas: string | bigint;
  baseGas: string | bigint;
  gasPrice: string | bigint;
  gasToken: string;
  refundReceiver: string;
  nonce: number | bigint;
};

export interface SafeTypedData {
  domain: SafeDomain;
  types: Record<string, { name: string; type: string }[]>;
  primaryType: string;
  message: SafeTxMessage;
}

export function messageFromTx(tx: SafeTransaction): SafeTxMessage {
  const d = tx.data;
  return {
    to: d.to, value: d.value, data: d.data, operation: d.operation, safeTxGas: d.safeTxGas,
    baseGas: d.baseGas, gasPrice: d.gasPrice, gasToken: d.gasToken, refundReceiver: d.refundReceiver, nonce: d.nonce,
  };
}

export function buildSafeTypedData(domain: SafeDomain, message: SafeTxMessage, overrides: Partial<Pick<SafeTypedData, "types" | "primaryType">> = {}): SafeTypedData {
  return {
    domain,
    types: overrides.types ?? (SAFE_TX_TYPES as never),
    primaryType: overrides.primaryType ?? "SafeTx",
    message,
  };
}

/** EIP-712 digest = keccak256(0x1901 || domainSeparator || hashStruct(message)). */
export function digestOf(td: SafeTypedData): string {
  return TypedDataEncoder.hash(td.domain, td.types, td.message);
}

export function domainSeparatorOf(td: SafeTypedData): string {
  return TypedDataEncoder.hashDomain(td.domain);
}

export async function signTypedDataWith(wallet: Wallet, td: SafeTypedData): Promise<string> {
  return wallet.signTypedData(td.domain, td.types, td.message);
}

export function recoverSigner(td: SafeTypedData, signature: string): string {
  return getAddress(verifyTypedData(td.domain, td.types, td.message, signature));
}

const SAFE_VIEW_ABI = [
  "function checkNSignatures(bytes32 dataHash, bytes data, bytes signatures, uint256 requiredSignatures) view",
  "function getTransactionHash(address to,uint256 value,bytes data,uint8 operation,uint256 safeTxGas,uint256 baseGas,uint256 gasPrice,address gasToken,address refundReceiver,uint256 _nonce) view returns (bytes32)",
  "function domainSeparator() view returns (bytes32)",
  "function nonce() view returns (uint256)",
];

export function safeView(provider: JsonRpcProvider, safeAddress: string) {
  return new Contract(safeAddress, SAFE_VIEW_ABI, provider);
}

/** The digest the Safe itself computes on-chain for a message (the only one that matters for execution). */
export async function onChainDigest(provider: JsonRpcProvider, safeAddress: string, m: SafeTxMessage): Promise<string> {
  return safeView(provider, safeAddress).getTransactionHash(
    m.to, m.value, m.data, m.operation, m.safeTxGas, m.baseGas, m.gasPrice, m.gasToken, m.refundReceiver, m.nonce,
  );
}

/**
 * Does the Safe accept `signature` as 1 valid owner signature over the Safe's OWN digest of `expected`?
 * Returns the revert reason when rejected.
 */
export async function safeAcceptsSignature(
  provider: JsonRpcProvider,
  safeAddress: string,
  expected: SafeTxMessage,
  signature: string,
): Promise<{ accepted: boolean; reason?: string }> {
  const digest = await onChainDigest(provider, safeAddress, expected);
  try {
    await safeView(provider, safeAddress).checkNSignatures(digest, "0x", signature, 1);
    return { accepted: true };
  } catch (e) {
    const m = e as { reason?: string; shortMessage?: string };
    return { accepted: false, reason: m.reason ?? m.shortMessage ?? "revert" };
  }
}
