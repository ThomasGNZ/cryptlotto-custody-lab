# CryptLotto Custody Lab

Isolated, **testnet-only** lab for technically validating the CUS-002 custody architecture
(Safe 3/5 multisig, EIP-712 SafeTx signatures, ERC-20 / batch / admin flows).

**Not production.** No mainnet, no real funds, no production keys, no hardware validation unless explicitly
recorded with device evidence. It is not an approval of hardware, custody, governance, financing or legal authorisation.

## Network rules
Chain 31337 (local anvil) and 80002 (Polygon Amoy) are allowed. 137 is blocked; every other chain is rejected (fail-closed).
See `src/security/networkGuard.ts` and `docs/SECURITY.md`.

## Install
Requires Node >= 20 and Foundry 1.10.1 (`forge`, `anvil`; sha256-verified release, not on PATH by default: `~/.foundry/bin`).
```
npm install
cp .env.example .env     # lab values only; never commit .env
npm run env:check
```

## Versions (exact)
ethers 6.17.0, @safe-global/protocol-kit 8.0.12 (+ types-kit 4.0.1), Safe contracts v1.4.1 (SafeL2, canonical on Amoy),
OpenZeppelin 5.6.1, forge-std v1.10.0, solc 0.8.28 (evm cancun), vitest 5.1.2, TypeScript 7.0.2.

## Run
```
forge build && forge test
npx vitest run                  # starts its own anvil
npm run evidence:report         # summary + CUS-002 compliance matrix
npx tsx scripts/audit.ts        # static internal audit
```
Scripts (need a running anvil with `LAB_CHAIN_ID=31337 LAB_RPC_URL=http://127.0.0.1:8545`):
`deploy-test-contracts.ts`, `create-test-safe.ts`, `generate-test-transactions.ts`, `verify-signatures.ts`.

## Keys, deployer and Amoy preflight (Phase 3)
Local runs use throwaway in-memory keys. For Amoy: `npm run keygen -- --network 80002` (encrypted keystores under git-ignored `.lab-keys/`, passphrase asked at run time, never stored), fund only the deployer, set `LAB_DEPLOYER_ADDRESS_ACK`, then `npm run preflight:amoy` (read-only, two independent RPCs) and, after a restart, `npm run owners:recovery` (recovers the 5 owners and checks every 3-of-5 signing subset; read-only). Details and limits: `docs/SECURITY.md`, `docs/AMOY_EXECUTION_PLAN.md`. Nothing has been executed on Amoy.

## Layout
`contracts/` lab contracts + mocks, `script/` guarded Foundry deploys, `src/` safe, eip712, decoder, security, hardware, evidence,
`tests/` per area, `evidence/` generated results and reports, `docs/` architecture, security, test plan, hardware, status.

## Limitations
Software wallets only; nothing executed on Amoy yet; Document 11 test IDs beyond those supplied are not tracked;
hardware behaviour (what devices display) is unverified; the policy engine and decoder are lab prototypes.
See `docs/EXECUTION_STATUS.md`.
