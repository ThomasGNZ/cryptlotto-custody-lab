# Hardware Compatibility

**Status: no physical device has been connected or tested. Every hardware check is NOT TESTED.**
Software-wallet results in this lab are cryptographic tests, not hardware validation.
The compatibility notes below are static documentation checks performed on 2026-12-07. They do not establish device/firmware support, screen contents, or successful signatures.

## Target devices
Keystone 3 Pro, Ledger Flex, Trezor Safe 5, Trezor Safe 7.

## Architecture (`src/hardware/`)
- `types.ts`: `HardwareSigner` (`getDeviceInfo`, `getAddress`, `signTypedData`, `capabilities`), typed errors, hashing helpers. Every device signature is re-verified (recovered signer must equal the expected owner) before it is trusted.
- `adapters.ts`: `LedgerAdapter`, `TrezorAdapter`, `KeystoneAdapter` take an **injected vendor client**; no vendor/native SDK is installed yet. With no client, every call throws `HardwareUnavailableError` (`UnavailableSigner`); nothing is simulated.
- `softwareLabSigner.ts`: ethers-based signer, always `isHardware=false`.
- `matrix.ts`: 14 hardware checks (HW-01..HW-14, each mapped to a CUS-002 test) x 4 devices = 56 entries, all `NOT TESTED`. `recordHardwareResult` is the only way to set PASS/FAIL and demands complete operator evidence (operator, model, firmware, observed screen text, capture reference, timestamp); it rejects evidence that describes a software/mock signer.
- Generated report: `evidence/reports/hardware-matrix.json` (`npx tsx scripts/generate-hardware-matrix.ts`).

## API provenance (read from published type definitions, not from a device)
| Device | SDK | What was verified |
|---|---|---|
| Ledger Flex | Legacy adapter shape: `@ledgerhq/hw-app-eth` 7.14.0 (published `.d.ts` snapshot). Current official docs show `@ledgerhq/device-signer-kit-ethereum` with DMK. | Legacy methods `getAddress`, `getAppConfiguration`, `signEIP712Message`, `signEIP712HashedMessage` were checked against the package types on 2026-11-30, not a device. Ledger's migration guide replaces `signEIP712Message` with observable-based `signTypedData`; use the current DMK path for a future integration. EIP-712 Clear Signing is conditional on matching domain metadata, and otherwise may be blind signing. Do not infer readable device review from the SDK method alone. |
| Keystone 3 Pro | `@keystonehq/bc-ur-registry-eth` 0.23.2 (type snapshot) | Vendor guide describes UR `eth-sign-request`, EIP-712 JSON UTF-8 bytes, `DataType.typedData = 2`, animated QR transport, and response QR parsing. It states Multi-coin firmware M-5.0+ as an integration requirement; that is not confirmation for a specific 3 Pro firmware. |
| Trezor Safe 5 / 7 | Adapter modeled on `@trezor/connect` 10.x | Current Trezor docs confirm `ethereumSignTypedData({path, data, metamask_v4_compat})` with complete EIP-712 data and automatic hash calculation when needed. The adapter's injected client's exact published response types have not been compiled against an installed pinned SDK; model-specific firmware/display behavior remains unverified. |

Official references checked: [Ledger migration from hw-app-eth to DMK](https://developers.ledger.com/docs/device-interaction/dmk-ts/integration/migrations/signers/eth/hw_app_eth_to_dmk), [Ledger Clear Signing requirements for typed data](https://developers.ledger.com/docs/clear-signing/for-wallets), [Keystone Ethereum integration guide](https://github.com/KeystoneHQ/Keystone-developer-hub/blob/main/integration/ethereum.md), and [Trezor Connect v10 typed-data migration/API](https://github.com/trezor/trezor-suite/blob/develop/packages/connect-plugin-ethereum/README.md). These references document SDK flows only; none validate hardware compatibility for this lab's SafeTx payload.

### Integration gate
- Do not add vendor packages until a device is acquired and the chosen SDK/transport versions are pinned and reviewed.
- Before using Ledger Flex for SafeTx, prove on the device whether the `Safe` EIP-712 domain has registry metadata and whether the display is readable or blind; EIP-712 signing support alone is insufficient.
- For Keystone, implement and test request/response correlation, UR framing, address/path binding, and chain/domain consistency; signing request metadata such as an optional `chainId` must not be treated as a substitute for validating the typed-data domain.
- For Trezor Safe 5 and Safe 7, validate the exact Connect package types, model/firmware support, signature recovery, and on-screen review independently for each model.
- Keep all four device rows in the hardware matrix **NOT TESTED** until an operator captures device-backed evidence under the documented procedure.

## Policy for blind signing
If a device can only sign hashes, the adapter refuses unless `allowBlindHash: true`; such results carry `viaBlindHash: true`. A user rejection is never retried as hash-only.

## What must be verified on real devices (cannot be established in software)
See `capabilities.mustVerifyOnDevice` per adapter and `HW_CHECKS`. Key questions: which SafeTx fields (to, value, data, operation, nonce, domain) each device actually displays vs only a hash; DELEGATECALL visibility; MultiSend/batch display and Keystone QR frame limits; behaviour for Safe 5 vs Safe 7 firmware.

## Test categories (from the brief)
1. Automated without hardware: done in Phases 3-5 (software signers).
2. Needs physical devices: HW-01..HW-14.
3. Needs manual validation: on-screen reading (HW-03..HW-13).
4. Needs Security/Custody approval: HW-14 (independence of devices, seeds and custodians).
