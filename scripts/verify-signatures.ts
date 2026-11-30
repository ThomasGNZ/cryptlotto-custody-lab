/** Offline verifier (no RPC): recovers each signer from the SafeTx EIP-712 digest and checks owner set + threshold. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { getAddress, verifyTypedData } from "ethers";
import { SAFE_TX_TYPES } from "../src/safe/proposal.js";

const file = process.argv[2] ?? fileURLToPath(new URL("../evidence/transactions/proposals-31337.json", import.meta.url));
const j = JSON.parse(readFileSync(file, "utf8"));
const owners = new Set<string>(j.owners.map(getAddress));
let failed = 0;
for (const [name, p] of Object.entries<any>(j.proposals)) {
  const d = p.data;
  const msg = { to: d.to, value: d.value, data: d.data, operation: d.operation, safeTxGas: d.safeTxGas, baseGas: d.baseGas, gasPrice: d.gasPrice, gasToken: d.gasToken, refundReceiver: d.refundReceiver, nonce: d.nonce };
  const valid = new Set<string>();
  for (const s of p.signatures) {
    try {
      const rec = getAddress(verifyTypedData({ chainId: BigInt(j.chain_id), verifyingContract: j.safe }, SAFE_TX_TYPES as never, msg, s.data));
      if (rec === getAddress(s.signer) && owners.has(rec)) valid.add(rec);
    } catch {
      /* invalid signature: not counted */
    }
  }
  const ok = valid.size >= j.threshold;
  if (!ok) failed++;
  console.log(`${ok ? "OK  " : "FAIL"} ${name}: ${valid.size}/${j.threshold} valid owner signatures`);
}
process.exit(failed ? 1 : 0);
