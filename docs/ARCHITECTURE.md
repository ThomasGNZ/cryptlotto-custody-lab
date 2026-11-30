# Architecture (in progress)

## Lab contracts (Phase 2)
- `contracts/TestToken.sol`: OZ 5.6.1 ERC-20 + ERC-2612 permit, 6 decimals, symbol `LABX`, open mint. No value; not USDT0.
- `contracts/TestBatch.sol`: pulls via `transferFrom` (needs allowance).
  - **Atomic** (`atomicTransfers*`): any failing op reverts the whole batch. No partial state.
  - **Independent** (`independentTransfers*`): ops run in order; failures emit `OpExecuted(success=false)` and
    later ops still run. Partial execution is possible and must be visible to signers.
  - `hashOps` = keccak256(abi.encode(ops)), order- and value-sensitive; `*WithHash` reverts on mismatch.
- Note: the production-relevant batch mechanism is Safe's MultiSend (delegatecall). `TestBatch` is a lab
  model for ordering/identification/tamper detection; MultiSend is tested in Phase 3/5.

## Toolchain notes
- Solc 0.8.28, `evm_version = cancun` (OZ 5.6.1 uses `mcopy`; paris fails to compile). Confirm Amoy supports Cancun before deploying there.
- forge-std v1.10.0 pinned in `lib/` (installed with `--no-git`).
- Foundry Solidity tests live in `test/` (Foundry convention); TypeScript tests in `tests/`.

## Safe 3/5 (Phase 3)
- **Version:** Safe v1.4.1 (SafeL2 singleton). v1.4.1 is the canonical deployment on Amoy (80002); v1.5.0 has no Amoy deployment, so it is not used.
- **Local infra:** `scripts/fetch-safe-bytecode.ts` reads (eth_getCode only) the canonical contracts from Amoy into `fixtures/safe-v1.4.1-amoy.json`; `src/safe/localInfra.ts` installs the identical bytecode at the same addresses on anvil via `anvil_setCode`. Test asserts code hashes match.
- **Owners:** 5 ephemeral in-memory software wallets (`createLabOwners`), never persisted. Software keys = cryptographic lab tests, NOT hardware validation.
- **SDK split:** protocol-kit 8.x (viem inside) for Safe deployment/tx building/signing; ethers for independent EIP-712 recovery (`validateSignatures`) and raw signing (`signRaw`). SDK traffic goes through an EIP-1193 adapter over the guarded provider.
- **Validation layers:** off-chain recovery + owner/uniqueness/threshold check, and on-chain `checkNSignatures(dataHash,data,signatures,required)` (v1.4.1 ABI has no executor arg).
- **Findings:** protocol-kit refuses to sign as a non-owner (good control); anvil `pending` tx count can lag `latest`, so local tests use `LocalProvider` (no ethers cache, pending->latest).
- Public Amoy RPC `rpc-amoy.polygon.technology` did not resolve (DNS); `polygon-amoy-bor-rpc.publicnode.com` is the default now.

## EIP-712 (Phase 4)
- **SafeTx** (Safe v1.4.1): domain `{chainId, verifyingContract=Safe}` only (no name/version); primary type `SafeTx` with 10 fields. Digest verified equal to the Safe's on-chain `getTransactionHash` and the SDK hash.
- **ERC-20 Permit** (ERC-2612): domain `{name, version, chainId, verifyingContract=token}`, type `Permit`. Different domain, type and verifier: a SafeTx signature is not a valid permit and vice versa (tested).
- Negative cases are accepted as "rejected" only when the Safe's on-chain `checkNSignatures` reverts with GS026 AND off-chain recovery against the correct typed data does not yield the owner. Each has a positive control.
- Note (N6): a signature over a future nonce is valid for that nonce only; it cannot be used for the current one.
