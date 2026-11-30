# Security

Scope: a testnet-only lab. Nothing here approves hardware, custody, governance, financing or legal matters, and production is out of scope.

## Hard rules and how they are enforced
| Rule | Enforcement | Verified by |
|---|---|---|
| Only chains 31337 and 80002; 137 (and anything else) blocked | `src/security/networkGuard.ts` allow-list, fail-closed; config checked before any call; live `eth_chainId` re-checked on connect and before every send-type RPC | `tests/security/networkGuard.test.ts`, `tests/security/rpc-swap.test.ts` (fake RPC that reports 0x89, or switches to 0x89 after connecting: tx never reaches the node) |
| No production-looking RPC | URL patterns rejected (`polygon-rpc.com`, `*mainnet*`, ...); remote RPC must be https | unit tests |
| No mainnet deploy | Foundry scripts revert unless `block.chainid` in {31337, 80002}; the deploy/safe/proposal scripts start in `scripts/lib/runtime.ts` (guard); read-only or offline scripts (`environment-check`, `fetch-safe-bytecode`, `verify-signatures`, report generators) use the guard directly or send nothing | `test/DeployGuard.t.sol`; real run with `LAB_CHAIN_ID=137` aborts |
| Only guarded providers can send | `assertGuarded()` in `src/safe/labSafe.ts` and `localInfra.ts`: a plain provider is refused; send-type RPC methods are matched by pattern (`eth_send*`, `eth_sign*`, `personal_*`, `wallet_*`, bundles/4337) | `tests/audit/p1-guard.test.ts` (G-A..G-F) |
| Local-only helpers | `anvil_setCode`/`anvil_setBalance` helpers refuse any chain but 31337 | code review, audit script |
| No secrets in git | `.gitignore` (`.env*`, keys, seeds, `.lab-keys/`); `.env.example` holds placeholders only; lab keys are ephemeral, in memory | `scripts/audit.ts` (planted-key mutation test flagged it) |
| Evidence never contains secrets | recorder refuses to write if a registered lab key appears; report generator scans for sensitive keys/PEM/credentials and refuses to write | `tests/unit/evidence-summary.test.ts` |
| No real hardware results unless real | hardware matrix entries are NOT TESTED; PASS/FAIL requires complete operator evidence and rejects software/mock descriptions | `tests/hardware/matrix.test.ts` |

## Threats considered
- **Swapped or lying RPC**: guard re-verifies chain id; residual risk: an RPC on an allowed chain can still lie about state (balances, nonces, code). Cross-check critical reads with a second RPC for Amoy runs.
- **Wrong/tampered signatures**: SafeTx digest equals the Safe's own on-chain digest; negative cases (chain, Safe, verifier, primary type, field order, data, nonce, non-owner, bit-flip) are rejected with `GS026` (tests TEST-005/007).
- **Blind signing**: adapters refuse hash-only signing unless explicitly allowed; results are flagged. What each real device displays is unverified (HW checks).
- **Dangerous Safe features** (TEST-010/012): DELEGATECALL can overwrite Safe storage; modules bypass the quorum and the transaction guard; guards can lock a Safe. Mitigation is off-chain policy + review; the lab policy engine is a prototype.
- **Allowances** (TEST-011): unlimited approvals flagged; spender limited to allowance; revocable.
- **Owner loss** (TEST-017): recovery works up to 2 lost owners; with 3 lost there is no on-chain recovery.
- **Supply chain**: exact dependency pins, lockfile, `npm audit` in the audit script. Vendor hardware SDKs are deliberately not installed.

## Secrets handling
Only throwaway keys: generated in memory per run, never written. Amoy runs need `LAB_FUNDER_PRIVATE_KEY` from a gitignored `.env`; it must be a dedicated testnet key. Never put a production key, seed or recovery phrase in this repository or environment.

## Known limitations
- Heuristic static audit only; no Slither/Mythril/Echidna run; not an external audit.
- Mock contracts (`contracts/mocks`, `TestBatch`, `TestToken`) are intentionally unsafe (open mint, delegate writer, bypass module).
- Public bytecode fixture is copied from Amoy; its code hashes are checked locally, not re-fetched each run.
- Nothing has run on Amoy yet.
