import type { SafeTransaction } from "@safe-global/types-kit";
import { buildSafeTypedData, digestOf, messageFromTx } from "../eip712/safeTx.js";

/**
 * What a signer is about to sign (a digest shown on a device / typed data) must equal the digest of the
 * proposal the humans reviewed. Returns the mismatch (if any); never trust either side alone.
 */
export function checkProposalConsistency(
  proposal: SafeTransaction,
  ctx: { chainId: bigint; safeAddress: string },
  digestToSign: string,
): { consistent: boolean; expected: string; got: string } {
  const expected = digestOf(buildSafeTypedData({ chainId: ctx.chainId, verifyingContract: ctx.safeAddress }, messageFromTx(proposal)));
  return { consistent: expected.toLowerCase() === digestToSign.toLowerCase(), expected, got: digestToSign };
}
