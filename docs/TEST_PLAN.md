# Test Plan

Layers and how to run them (Foundry on PATH: `~/.foundry/bin`):

| Layer | Command | Scope |
|---|---|---|
| Solidity | `forge test` | TestToken, TestBatch, deploy chain guard |
| Unit / security | `npx vitest run tests/unit tests/security` | network guard, fake-RPC swap, evidence generator, scanner |
| Safe / EIP-712 | `npx vitest run tests/safe tests/eip712` | 3/5 setup, proposal/signature flow, SafeTx + Permit, 9 negatives |
| CUS-002 automated | `npx vitest run tests/cus002` | TEST-003..014, 015a, 017, 018a; writes `evidence/test-results/*.json` |
| Hardware plumbing | `npx vitest run tests/hardware` | adapters with fakes; matrix rules (NOT hardware validation) |
| Reports | `npm run evidence:report` | summary.json + compliance matrix |
| Audit | `npx tsx scripts/audit.ts` | static findings (exit 1 on CRITICAL) |

`npx vitest run` starts and stops its own anvil (port 18545, chain 31337).

## Status vocabulary
PASS only when assertions ran and held; FAIL; BLOCKED (cannot run, dependency missing); NOT TESTED (no evidence). Missing evidence is NOT TESTED, never PASS.

## Four categories
1. Automated without hardware: TEST-003..014, 015a, 017, 018a (software wallets, local anvil).
2. Needs physical devices: HW-01..HW-14 x Keystone 3 Pro, Ledger Flex, Trezor Safe 5/7 (56 entries, all NOT TESTED).
3. Needs manual validation: what each device screen displays (HW-03..HW-13); full TEST-015 services.
4. Needs Security/Custody approval: owner independence (TEST-018, HW-14).

## Not yet covered
- Document 11 tests other than the 15 IDs provided (TEST-001, 002, 016, 019+): text not supplied.
- Execution on Polygon Amoy (infrastructure exists: canonical Safe v1.4.1 on 80002; needs a throwaway funded testnet key and persisted lab owner keys in a gitignored location).
