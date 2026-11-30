# Hardware Compatibility

**Status: no physical device has been connected or tested. Every hardware check is NOT TESTED.**
Software-wallet results in this lab are cryptographic tests, not hardware validation.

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
| Ledger Flex | `@ledgerhq/hw-app-eth` 7.14.0 | `getAddress`, `getAppConfiguration`, `signEIP712Message(path, {domain,types,primaryType,message}, fullImplem?)`, `signEIP712HashedMessage(path, domainHash, structHash)` exist with those signatures. Vendor note: `signEIP712Message` is not compatible with Nano S; fall back to the hashed method. |
| Keystone 3 Pro | `@keystonehq/bc-ur-registry-eth` 0.23.2 | `EthSignRequest.constructETHRequest(signData, DataType, hdPath, xfp, uuid, chainId, address, origin)`; `DataType.typedData = 2`; response `ETHSignature.getSignature()/getRequestId()`. Air-gapped QR flow: a bridge must be built at integration time. |
| Trezor Safe 5 / 7 | `@trezor/connect` 10.0.1 | Only the method name `ethereumSignTypedData` was confirmed (vendor changelog). **Parameter/response shapes in `TrezorConnectClient` are an unverified local model** and must be checked against the SDK version actually used. |

## Policy for blind signing
If a device can only sign hashes, the adapter refuses unless `allowBlindHash: true`; such results carry `viaBlindHash: true`. A user rejection is never retried as hash-only.

## What must be verified on real devices (cannot be established in software)
See `capabilities.mustVerifyOnDevice` per adapter and `HW_CHECKS`. Key questions: which SafeTx fields (to, value, data, operation, nonce, domain) each device actually displays vs only a hash; DELEGATECALL visibility; MultiSend/batch display and Keystone QR frame limits; behaviour for Safe 5 vs Safe 7 firmware.

## Test categories (from the brief)
1. Automated without hardware: done in Phases 3-5 (software signers).
2. Needs physical devices: HW-01..HW-14.
3. Needs manual validation: on-screen reading (HW-03..HW-13).
4. Needs Security/Custody approval: HW-14 (independence of devices, seeds and custodians).
