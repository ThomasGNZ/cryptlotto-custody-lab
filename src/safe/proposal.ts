import { Contract, Interface, getAddress, verifyTypedData, type JsonRpcProvider, type Wallet } from "ethers";
import { EthSafeSignature } from "@safe-global/protocol-kit";
import type Safe from "@safe-global/protocol-kit";
import type { SafeTransaction } from "@safe-global/types-kit";
import { connectLabSafe } from "./labSafe.js";

/** EIP-712 types of a Safe v1.4.1 transaction (domain: { chainId, verifyingContract = Safe }). */
export const SAFE_TX_TYPES = {
  SafeTx: [
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "data", type: "bytes" },
    { name: "operation", type: "uint8" },
    { name: "safeTxGas", type: "uint256" },
    { name: "baseGas", type: "uint256" },
    { name: "gasPrice", type: "uint256" },
    { name: "gasToken", type: "address" },
    { name: "refundReceiver", type: "address" },
    { name: "nonce", type: "uint256" },
  ],
} as const;

const ERC20_IFACE = new Interface(["function transfer(address to, uint256 amount) returns (bool)"]);

export const SAFE_CHECK_ABI = [
  "function checkNSignatures(bytes32 dataHash, bytes data, bytes signatures, uint256 requiredSignatures) view",
  "function nonce() view returns (uint256)",
];

export async function proposeErc20Transfer(safe: Safe, token: string, to: string, amount: bigint): Promise<SafeTransaction> {
  return safe.createTransaction({
    transactions: [{ to: token, value: "0", data: ERC20_IFACE.encodeFunctionData("transfer", [to, amount]) }],
  });
}

/** Signs a proposal as one specific owner (EIP-712 SafeTx via protocol-kit). */
export async function signAsOwner(provider: JsonRpcProvider, safeAddress: string, owner: Wallet, tx: SafeTransaction) {
  const s = await connectLabSafe(provider, safeAddress, owner);
  return s.signTransaction(tx);
}

/** Merges signatures from several signed copies of the same proposal. */
export function mergeSignatures(base: SafeTransaction, others: SafeTransaction[]): SafeTransaction {
  for (const o of others) for (const sig of o.signatures.values()) base.addSignature(sig);
  return base;
}

export interface SignatureValidation {
  ok: boolean;
  problems: string[];
  validSigners: string[];
}

/**
 * Off-chain validation of collected signatures: recovers each signer from the EIP-712 digest independently
 * (ethers, not protocol-kit), checks owner membership, uniqueness and threshold. Does not trust the claimed signer.
 */
export async function validateSignatures(
  provider: JsonRpcProvider,
  safe: Safe,
  tx: SafeTransaction,
): Promise<SignatureValidation> {
  const problems: string[] = [];
  const valid = new Set<string>();
  const chainId = BigInt(await provider.send("eth_chainId", []));
  const safeAddress = await safe.getAddress();
  const owners = new Set((await safe.getOwners()).map(getAddress));
  const threshold = await safe.getThreshold();
  const d = tx.data;
  const message = {
    to: d.to,
    value: d.value,
    data: d.data,
    operation: d.operation,
    safeTxGas: d.safeTxGas,
    baseGas: d.baseGas,
    gasPrice: d.gasPrice,
    gasToken: d.gasToken,
    refundReceiver: d.refundReceiver,
    nonce: d.nonce,
  };
  for (const sig of tx.signatures.values()) {
    try {
      const recovered = getAddress(verifyTypedData({ chainId, verifyingContract: safeAddress }, SAFE_TX_TYPES as never, message, sig.data));
      if (recovered !== getAddress(sig.signer)) problems.push(`claimed signer ${sig.signer} != recovered ${recovered}`);
      else if (!owners.has(recovered)) problems.push(`${recovered} is not an owner`);
      else if (valid.has(recovered)) problems.push(`duplicate signer ${recovered}`);
      else valid.add(recovered);
    } catch (e) {
      problems.push(`unrecoverable signature from ${sig.signer}: ${(e as Error).message.slice(0, 80)}`);
    }
  }
  if (valid.size < threshold) problems.push(`only ${valid.size} valid signatures, threshold ${threshold}`);
  return { ok: problems.length === 0, problems, validSigners: [...valid] };
}

/** On-chain check: Safe.checkNSignatures (view). Throws on invalid/insufficient signatures. */
export async function checkSignaturesOnChain(provider: JsonRpcProvider, safe: Safe, tx: SafeTransaction): Promise<void> {
  const safeAddress = await safe.getAddress();
  const hash = await safe.getTransactionHash(tx);
  const sigBytes = "0x" + [...tx.signatures.values()]
    .sort((a, b) => (BigInt(a.signer) < BigInt(b.signer) ? -1 : 1))
    .map((s) => s.data.slice(2))
    .join("");
  const c = new Contract(safeAddress, SAFE_CHECK_ABI, provider);
  await c.checkNSignatures(hash, "0x", sigBytes, await safe.getThreshold());
}

/**
 * Signs the SafeTx EIP-712 typed data directly with ethers (bypasses the SDK owner check). Used to produce
 * signatures from non-owners or to cross-check the SDK. Returns an EthSafeSignature.
 */
export async function signRaw(provider: JsonRpcProvider, safeAddress: string, signer: Wallet, tx: SafeTransaction) {
  const chainId = BigInt(await provider.send('eth_chainId', []));
  const d = tx.data;
  const sig = await signer.signTypedData({ chainId, verifyingContract: safeAddress }, SAFE_TX_TYPES as never, {
    to: d.to, value: d.value, data: d.data, operation: d.operation, safeTxGas: d.safeTxGas, baseGas: d.baseGas,
    gasPrice: d.gasPrice, gasToken: d.gasToken, refundReceiver: d.refundReceiver, nonce: d.nonce,
  });
  return new EthSafeSignature(signer.address, sig);
}
