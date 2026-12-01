import { getAddress, type JsonRpcProvider, type Wallet } from "ethers";
import { assertGuarded } from "../security/networkGuard.js";
import { connectLabSafe, LAB_THRESHOLD, OWNER_COUNT_EXPECTED } from "./labSafe.js";
import { checkSignaturesOnChain, mergeSignatures, signAsOwner, validateSignatures } from "./proposal.js";

export type RecoveryStatus = "PASS" | "FAIL" | "NOT TESTED";

export interface SubsetCheck { subset: number[]; offchainOk: boolean; onchainOk: boolean; executed?: boolean }

export interface RecoveryInput {
  /** Public addresses recorded when the keys were generated. */
  manifestOwners: string[];
  /** Addresses of the keys actually recovered from the encrypted keystore (null = could not be recovered). */
  recovered: (string | null)[];
  /** Owners read from the Safe contract; undefined = no Safe was checked. */
  onchainOwners?: string[];
  signingChecks?: SubsetCheck[];
  /** Threshold stored in the Safe contract: MUST be exactly LAB_THRESHOLD (3 valid signatures also satisfy a 1- or 2-of-5). */
  onchainThreshold?: number;
  /** Safe nonce read before and after the check: unchanged for a view-only check, +1 after one execution. */
  nonceBefore?: number;
  nonceAfter?: number;
  executed?: boolean;
  /** Number of signing subsets that MUST have been checked (all 3-of-5 combinations = 10). */
  requiredSubsets?: number;
}

export interface RecoveryVerdict { status: RecoveryStatus; reasons: string[] }

/** All index subsets of size k out of n. */
export function subsetsOf(n: number, k: number): number[][] {
  const out: number[][] = [];
  const rec = (start: number, cur: number[]) => {
    if (cur.length === k) { out.push([...cur]); return; }
    for (let i = start; i < n; i++) rec(i + 1, [...cur, i]);
  };
  rec(0, []);
  return out;
}

/**
 * Honest status for an owner-recovery run.
 *  FAIL        = something was checked and is wrong (missing/corrupt key, address mismatch, bad signature set)
 *  NOT TESTED  = nothing is wrong so far but the run is INCOMPLETE (no Safe given, signing not exercised)
 *  PASS        = all 5 owners recovered, equal to the manifest AND to the on-chain owner set, and EVERY 3-of-5 subset signs
 *                valid off-chain and on-chain. Nothing less is ever PASS.
 */
export function evaluateRecovery(i: RecoveryInput): RecoveryVerdict {
  const fail: string[] = [];
  const incomplete: string[] = [];
  const want = OWNER_COUNT_EXPECTED;
  if (i.manifestOwners.length !== want) fail.push(`manifest lists ${i.manifestOwners.length} owners, expected ${want}`);
  if (i.recovered.length !== want) fail.push(`${i.recovered.length} owner slots recovered, expected ${want}`);
  const missing = i.recovered.map((a, n) => (a ? null : n + 1)).filter((x) => x !== null);
  if (missing.length) fail.push(`owner(s) ${missing.join(", ")} could not be recovered`);
  const rec = i.recovered.filter((a): a is string => Boolean(a)).map(getAddress);
  if (new Set(rec).size !== rec.length) fail.push("recovered owner addresses are not distinct");
  if (!missing.length && i.recovered.length === i.manifestOwners.length) {
    i.manifestOwners.forEach((m, n) => { if (rec[n] !== getAddress(m)) fail.push(`owner ${n + 1} differs from the manifest`); });
  }
  if (i.onchainOwners) {
    const on = i.onchainOwners.map(getAddress).sort();
    if (on.join() !== [...rec].sort().join()) fail.push("recovered owners differ from the owners stored in the Safe contract");
    if (i.onchainThreshold === undefined) incomplete.push("the Safe threshold was not read");
    else if (i.onchainThreshold !== LAB_THRESHOLD) fail.push(`Safe threshold is ${i.onchainThreshold}, the 3/5 architecture requires exactly ${LAB_THRESHOLD}`);
    if (i.nonceBefore === undefined || i.nonceAfter === undefined) incomplete.push("the Safe nonce was not read before and after");
    else if (i.executed ? i.nonceAfter !== i.nonceBefore + 1 : i.nonceAfter !== i.nonceBefore) {
      fail.push(`Safe nonce went ${i.nonceBefore} -> ${i.nonceAfter}, expected ${i.executed ? "+1 after one execution" : "unchanged for a view-only check"}`);
    }
    const need = i.requiredSubsets ?? subsetsOf(want, LAB_THRESHOLD).length;
    const checks = i.signingChecks ?? [];
    if (!checks.length) incomplete.push("3-of-5 signing was not exercised");
    else {
      const seen = new Set(checks.map((c) => c.subset.join()));
      if (seen.size < need) incomplete.push(`only ${seen.size} of ${need} signing subsets were exercised`);
      for (const c of checks) if (!c.offchainOk || !c.onchainOk) fail.push(`subset [${c.subset.map((x) => x + 1).join(",")}] failed (off-chain ${c.offchainOk}, on-chain ${c.onchainOk})`);
    }
  } else {
    incomplete.push("no Safe address given: on-chain owners and 3-of-5 signing not checked");
  }
  if (fail.length) return { status: "FAIL", reasons: [...fail, ...incomplete] };
  if (incomplete.length) return { status: "NOT TESTED", reasons: incomplete };
  return { status: "PASS", reasons: [] };
}

/**
 * Signs a no-op proposal with EVERY 3-of-5 subset of the recovered owners and checks it off-chain (independent
 * recovery) and on-chain (Safe.checkNSignatures, a view call: no transaction). Optionally executes ONE of them
 * (local chains only; the caller must have verified the RPC is loopback).
 */
export async function checkAllThreeOfFive(
  provider: JsonRpcProvider, safeAddress: string, owners: Wallet[], opts: { executeOnLocal?: boolean; executor?: Wallet } = {},
): Promise<{ checks: SubsetCheck[]; onchainOwners: string[]; threshold: number; nonceBefore: number; nonceAfter: number; executedHash?: string }> {
  // the executor pays gas (owners sign off-chain and are not funded); default to owners[0] for view-only use
  assertGuarded(provider); // this function can submit a transaction (executeOnLocal): never through an unguarded provider
  const reader = await connectLabSafe(provider, safeAddress, opts.executor ?? owners[0]);
  const onchainOwners = (await reader.getOwners()).map(getAddress);
  const threshold = await reader.getThreshold();
  const nonceBefore = await reader.getNonce();
  const checks: SubsetCheck[] = [];
  // If the recovered keys are not exactly the Safe's owners, signing cannot meaningfully succeed: report the mismatch only.
  const sameSet = [...onchainOwners].sort().join() === owners.map((w) => getAddress(w.address)).sort().join();
  if (!sameSet) return { checks, onchainOwners, threshold, nonceBefore, nonceAfter: await reader.getNonce() };
  let executedHash: string | undefined;
  for (const subset of subsetsOf(owners.length, LAB_THRESHOLD)) {
    const tx = await reader.createTransaction({ transactions: [{ to: safeAddress, value: "0", data: "0x" }] });
    const signed = mergeSignatures(await signAsOwner(provider, safeAddress, owners[subset[0]], tx), [
      await signAsOwner(provider, safeAddress, owners[subset[1]], tx), await signAsOwner(provider, safeAddress, owners[subset[2]], tx)]);
    const v = await validateSignatures(provider, reader, signed);
    let onchainOk = false;
    try { await checkSignaturesOnChain(provider, reader, signed); onchainOk = true; } catch { /* stays false */ }
    const c: SubsetCheck = { subset, offchainOk: v.ok && v.validSigners.length === LAB_THRESHOLD, onchainOk };
    if (opts.executeOnLocal && !executedHash && c.offchainOk && onchainOk) {
      const res = await reader.executeTransaction(signed);
      await provider.waitForTransaction(res.hash);
      executedHash = res.hash;
      c.executed = true;
    }
    checks.push(c);
  }
  return { checks, onchainOwners, threshold, nonceBefore, nonceAfter: await reader.getNonce(), executedHash };
}
