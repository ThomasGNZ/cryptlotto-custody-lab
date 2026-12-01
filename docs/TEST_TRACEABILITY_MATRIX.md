# Matriz de trazabilidad: Documento 11 (TEST-001 a TEST-018)

Generada automáticamente por `scripts/generate-traceability.ts` el 2026-12-01T18:26:39.535Z a partir de los registros reales de `evidence/test-results/`.

> **Regla:** el estado sale solo del registro de evidencia. Que exista un archivo de prueba no implica PASS. Los IDs no se han renumerado. Los resultados son de laboratorio (anvil local, wallets de software); **no son validación de hardware**.

| ID | Implementación | Test | Tipo | Estado real (automatizado) | Hardware | Dependencia de hardware | Evidencia |
|---|---|---|---|---|---|---|---|
| TEST-001 | — | — | no definido (texto del Documento 11 no proporcionado) | NOT TESTED (sin implementación) | NOT TESTED | No determinable | ninguna |
| TEST-002 | — | — | no definido (texto del Documento 11 no proporcionado) | NOT TESTED (sin implementación) | NOT TESTED | No determinable | ninguna |
| TEST-003 | src/safe/labSafe.ts<br>src/safe/localInfra.ts | tests/cus002/a-basic.test.ts<br>tests/safe/safe-3of5.test.ts<br>tests/audit/p4-safe-3of5-validation.test.ts | automatizada, anvil local, wallets de software | PASS | NOT TESTED | Sí (HW-01) | TEST-003.json (sha256 f239e847fb7f…, PASS, commit 47a2b5b0+dirty) |
| TEST-004 | src/eip712/safeTx.ts<br>src/safe/proposal.ts | tests/cus002/a-basic.test.ts<br>tests/eip712/safeTx.test.ts | automatizada, anvil local, wallets de software | PASS | NOT TESTED | Sí (HW-02) | TEST-004.json (sha256 57f60688afea…, PASS, commit 47a2b5b0+dirty) |
| TEST-005 | src/eip712/safeTx.ts | tests/cus002/a-basic.test.ts<br>tests/eip712/safeTx.test.ts | automatizada, anvil local (casos negativos on-chain) | PASS | NOT TESTED | Sí (HW-03) | TEST-005.json (sha256 ed341dace5d8…, PASS, commit 47a2b5b0+dirty) |
| TEST-006 | src/safe/proposal.ts<br>src/decoder/decode.ts<br>src/security/txPolicy.ts | tests/cus002/a-basic.test.ts<br>tests/safe/safe-flow.test.ts | automatizada, anvil local | PASS | NOT TESTED | Sí (HW-04) | TEST-006.json (sha256 a616b1b0752b…, PASS, commit 47a2b5b0+dirty) |
| TEST-007 | src/decoder/decode.ts<br>src/security/txPolicy.ts | tests/cus002/a-basic.test.ts | automatizada, anvil local (negativa) | PASS | NOT TESTED | Sí (HW-05) | TEST-007.json (sha256 30154163b78b…, PASS, commit 47a2b5b0+dirty) |
| TEST-008 | contracts/TestBatch.sol<br>src/decoder/decode.ts | tests/cus002/b-batch-admin.test.ts<br>test/TestBatch.t.sol | automatizada, anvil local + Foundry | PASS | NOT TESTED | Sí (HW-06) | TEST-008.json (sha256 8b7ecf9cc0c4…, PASS, commit 47a2b5b0+dirty) |
| TEST-009 | src/decoder/decode.ts<br>src/safe/labSafe.ts | tests/cus002/b-batch-admin.test.ts | automatizada, anvil local | PASS | NOT TESTED | Sí (HW-07) | TEST-009.json (sha256 c475380ded40…, PASS, commit 47a2b5b0+dirty) |
| TEST-010 | contracts/mocks/DelegateWriter.sol<br>src/decoder/decode.ts<br>src/security/txPolicy.ts | tests/cus002/b-batch-admin.test.ts<br>tests/audit/p3-decoder-hardware-evidence.test.ts | automatizada, anvil local (demostración de riesgo) | PASS | NOT TESTED | Sí (HW-08) | TEST-010.json (sha256 70e2a3a48c3a…, PASS, commit 47a2b5b0+dirty) |
| TEST-011 | src/decoder/decode.ts<br>src/security/txPolicy.ts<br>contracts/TestToken.sol | tests/cus002/b-batch-admin.test.ts<br>tests/audit/p3-decoder-hardware-evidence.test.ts | automatizada, anvil local | PASS | NOT TESTED | Sí (HW-09) | TEST-011.json (sha256 c7eb53465a1b…, PASS, commit 47a2b5b0+dirty) |
| TEST-012 | contracts/mocks/MockModule.sol<br>contracts/mocks/MockGuard.sol<br>src/decoder/decode.ts | tests/cus002/c-modules-manipulation.test.ts | automatizada, anvil local | PASS | NOT TESTED | Sí (HW-10) | TEST-012.json (sha256 b2ae1efe0bcc…, PASS, commit 47a2b5b0+dirty) |
| TEST-013 | src/security/txPolicy.ts<br>src/decoder/decode.ts | tests/cus002/c-modules-manipulation.test.ts<br>tests/audit/p3-decoder-hardware-evidence.test.ts | automatizada, unitaria/política (prototipo de laboratorio) | PASS | N/A | No determinado (sin comprobación HW asignada; confirmar con Documento 11) | TEST-013.json (sha256 a7c9b3c47c01…, PASS, commit 47a2b5b0+dirty) |
| TEST-014 | src/security/consistency.ts<br>src/eip712/safeTx.ts | tests/cus002/c-modules-manipulation.test.ts | automatizada, anvil local | PASS | NOT TESTED | Sí (HW-11) | TEST-014.json (sha256 c86d858adf0b…, PASS, commit 47a2b5b0+dirty) |
| TEST-015 | src/security/networkGuard.ts | tests/cus002/d-resilience.test.ts<br>tests/security/rpc-swap.test.ts | parcial: solo subconjunto RPC (015a) automatizado | NOT TESTED | NOT TESTED | Sí (HW-12) | TEST-015.json (sha256 e17fa45888cd…, NOT TESTED, commit 47a2b5b0+dirty)<br>TEST-015a.json (sha256 44c2f23b8702…, PASS, commit 47a2b5b0+dirty) |
| TEST-016 | — | — | no definido (texto del Documento 11 no proporcionado) | NOT TESTED (sin implementación) | NOT TESTED | No determinable | ninguna |
| TEST-017 | src/safe/labSafe.ts | tests/cus002/d-resilience.test.ts | automatizada, anvil local | PASS | NOT TESTED | Sí (HW-13) | TEST-017.json (sha256 d22748e96e93…, PASS, commit 47a2b5b0+dirty) |
| TEST-018 | src/safe/labSafe.ts | tests/cus002/d-resilience.test.ts | parcial: solo distinción de direcciones/claves (018a); independencia organizativa requiere Seguridad/Custodia | NOT TESTED | NOT TESTED | Sí (HW-14) | TEST-018.json (sha256 fe9132dea381…, NOT TESTED, commit 47a2b5b0+dirty)<br>TEST-018a.json (sha256 e7660cb0c6fd…, PASS, commit 47a2b5b0+dirty) |

## Lectura
- **PASS (automatizado)** = las aserciones se ejecutaron y se cumplieron en anvil local con wallets de software. No equivale a TEST completo del Documento 11.
- **Hardware NOT TESTED** = ningún dispositivo físico conectado (Keystone 3 Pro, Ledger Flex, Trezor Safe 5/7).
- **TEST-001, TEST-002 y TEST-016**: el texto del Documento 11 no se proporcionó; no hay implementación ni evidencia. No se inventan.
- **TEST-015 y TEST-018** figuran NOT TESTED porque solo un subconjunto (015a RPC, 018a direcciones) está automatizado.


## Anexo: pruebas de endurecimiento y regresión (no son IDs del Documento 11)

Fuente: `evidence/reports/vitest-results.json` (generado 2026-12-01T18:18:57.624Z, commit 47a2b5b0+dirty, Node v24.19.0). Reproducir: `npm run test:report`.

**Totales:** 236 tests en 28 archivos: PASS 236, FAIL 0, NOT TESTED 0.

| Área | Archivo | Tests | PASS | FAIL |
|---|---|---|---|---|
| Auditoría: Network Guard | tests/audit/p1-guard.test.ts | 6 | 6 | 0 |
| Auditoría: Network Guard | tests/audit/p10-manual-record.test.ts | 5 | 5 | 0 |
| Auditoría: firmas / nonces / bytecode | tests/audit/p2-signatures-nonces.test.ts | 9 | 9 | 0 |
| Auditoría: decoder / hardware / evidencias | tests/audit/p3-decoder-hardware-evidence.test.ts | 10 | 10 | 0 |
| Auditoría: Safe 3/5 10 pasos | tests/audit/p4-safe-3of5-validation.test.ts | 8 | 8 | 0 |
| Auditoría: gas / política / higiene | tests/audit/p5-gas-measure.test.ts | 1 | 1 | 0 |
| Auditoría: gas / política / higiene | tests/audit/p6-phase3-regression.test.ts | 5 | 5 | 0 |
| Auditoría: gas / política / higiene | tests/audit/p7-source-hygiene.test.ts | 1 | 1 | 0 |
| Otros | tests/audit/p8-policy-completeness.test.ts | 29 | 29 | 0 |
| Otros | tests/audit/p9-recovery-independent.test.ts | 7 | 7 | 0 |
| CUS-002 (Documento 11) | tests/cus002/a-basic.test.ts | 5 | 5 | 0 |
| CUS-002 (Documento 11) | tests/cus002/b-batch-admin.test.ts | 7 | 7 | 0 |
| CUS-002 (Documento 11) | tests/cus002/c-modules-manipulation.test.ts | 3 | 3 | 0 |
| CUS-002 (Documento 11) | tests/cus002/d-resilience.test.ts | 5 | 5 | 0 |
| EIP-712 / SafeTx | tests/eip712/safeTx.test.ts | 14 | 14 | 0 |
| Adaptadores hardware (plomería, no hardware) | tests/hardware/adapters.test.ts | 9 | 9 | 0 |
| Adaptadores hardware (plomería, no hardware) | tests/hardware/matrix.test.ts | 4 | 4 | 0 |
| Adaptadores hardware (plomería, no hardware) | tests/hardware/ownership.test.ts | 6 | 6 | 0 |
| Preflight Amoy | tests/preflight/amoy-preflight.test.ts | 23 | 23 | 0 |
| Safe 3/5 | tests/safe/safe-3of5.test.ts | 4 | 4 | 0 |
| Safe 3/5 | tests/safe/safe-flow.test.ts | 3 | 3 | 0 |
| Gestión de claves / deployer / .env | tests/security/keygen-runtime.test.ts | 5 | 5 | 0 |
| Gestión de claves / deployer / .env | tests/security/keys.test.ts | 15 | 15 | 0 |
| Network Guard | tests/security/networkGuard.test.ts | 6 | 6 | 0 |
| Otros | tests/security/owners-recovery.test.ts | 17 | 17 | 0 |
| Otros | tests/security/passphrase-corruption.test.ts | 19 | 19 | 0 |
| Network Guard | tests/security/rpc-swap.test.ts | 4 | 4 | 0 |
| Unitarias (evidencias) | tests/unit/evidence-summary.test.ts | 6 | 6 | 0 |

<details><summary>Detalle por test</summary>

| Archivo | Test | Resultado |
|---|---|---|
| tests/cus002/a-basic.test.ts | CUS-002 A: connection, signing, domain, ERC-20, tamper TEST-003 connects, owners/threshold/version match, non-Safe rejected | PASS |
| tests/cus002/a-basic.test.ts | CUS-002 A: connection, signing, domain, ERC-20, tamper TEST-004 3 owners sign SafeTx, ethers recovers owners, Safe executes | PASS |
| tests/cus002/a-basic.test.ts | CUS-002 A: connection, signing, domain, ERC-20, tamper TEST-005 domain separator and digest equal on-chain; wrong domains rejected | PASS |
| tests/cus002/a-basic.test.ts | CUS-002 A: connection, signing, domain, ERC-20, tamper TEST-006 transfer needs exactly 3 signatures and moves exact amount | PASS |
| tests/cus002/a-basic.test.ts | CUS-002 A: connection, signing, domain, ERC-20, tamper TEST-007 tampered recipient/amount cannot execute and is flagged | PASS |
| tests/cus002/b-batch-admin.test.ts | CUS-002 B: batch, admin, delegatecall, allowances TEST-008 3-recipient MultiSendCallOnly batch: order preserved, executes atomically | PASS |
| tests/cus002/b-batch-admin.test.ts | CUS-002 B: batch, admin, delegatecall, allowances TEST-008 failing inner op reverts the whole batch (all-or-nothing) | PASS |
| tests/cus002/b-batch-admin.test.ts | CUS-002 B: batch, admin, delegatecall, allowances TEST-008 tampered batch (reordered / swapped recipient) cannot reuse signatures | PASS |
| tests/cus002/b-batch-admin.test.ts | CUS-002 B: batch, admin, delegatecall, allowances TEST-008 TestBatch independent mode: Safe tx succeeds although one op failed (visible only in events) | PASS |
| tests/cus002/b-batch-admin.test.ts | CUS-002 B: batch, admin, delegatecall, allowances TEST-009 owner/threshold admin ops need quorum, are flagged, and change state | PASS |
| tests/cus002/b-batch-admin.test.ts | CUS-002 B: batch, admin, delegatecall, allowances TEST-010 DELEGATECALL: decoded critical, blocked by policy, but executable by the Safe (slot 0 overwritten) | PASS |
| tests/cus002/b-batch-admin.test.ts | CUS-002 B: batch, admin, delegatecall, allowances TEST-011 approve via Safe: bounded, spendable by spender only up to allowance, revocable; unlimited flagged | PASS |
| tests/cus002/c-modules-manipulation.test.ts | CUS-002 C: modules/guards, manipulation, consistency TEST-012 module bypasses quorum; guard blocks owner txs but not modules | PASS |
| tests/cus002/c-modules-manipulation.test.ts | CUS-002 C: modules/guards, manipulation, consistency TEST-013 policy rejects every manipulated variant, accepts the legit one | PASS |
| tests/cus002/c-modules-manipulation.test.ts | CUS-002 C: modules/guards, manipulation, consistency TEST-014 proposal vs digest-to-sign divergence is detected | PASS |
| tests/cus002/d-resilience.test.ts | CUS-002 D: resilience, owner loss, independence TEST-015a dead RPC is rejected by the guard (fail closed) | PASS |
| tests/cus002/d-resilience.test.ts | CUS-002 D: resilience, owner loss, independence TEST-015a offline signing + execution resumes after outage | PASS |
| tests/cus002/d-resilience.test.ts | CUS-002 D: resilience, owner loss, independence TEST-017 loss of 1 and 2 owners keeps quorum; replacement by swapOwner | PASS |
| tests/cus002/d-resilience.test.ts | CUS-002 D: resilience, owner loss, independence TEST-017 loss of 3 owners (2 remain): no quorum, funds unspendable inside Safe | PASS |
| tests/cus002/d-resilience.test.ts | CUS-002 D: resilience, owner loss, independence TEST-018a 5 distinct EOA owners; all 10 subsets form a valid quorum; no pair does | PASS |
| tests/audit/p1-guard.test.ts | P1 network guard G-A (verified): protocol-kit/viem and ethers sends are blocked once the RPC flips to chain 137; nothing is forwarded | PASS |
| tests/audit/p1-guard.test.ts | P1 network guard G-B: an UNGUARDED provider must not be accepted by the Safe helpers | PASS |
| tests/audit/p1-guard.test.ts | P1 network guard G-C: other send-type RPC methods are blocked after a chain flip (4337 / private tx / bundles) | PASS |
| tests/audit/p1-guard.test.ts | P1 network guard G-D: chain 31337 requires a local RPC URL (a remote host claiming 31337 is rejected) | PASS |
| tests/audit/p1-guard.test.ts | P1 network guard G-E: RPC URLs with embedded credentials are rejected (they leak into logs/evidence) | PASS |
| tests/audit/p1-guard.test.ts | P1 network guard G-F (verified): transactions are signed with the CONFIGURED chain id (EIP-155), so a swapped backend cannot make them valid on another chain | PASS |
| tests/audit/p10-manual-record.test.ts | manual Windows TTY record as shipped it is NOT TESTED and consistent (no operator has run it) | PASS |
| tests/audit/p10-manual-record.test.ts | manual Windows TTY record writing PASS by hand without observations is rejected as inconsistent | PASS |
| tests/audit/p10-manual-record.test.ts | manual Windows TTY record all steps 'yes' but missing operator/date/environment/attestation is still not PASS | PASS |
| tests/audit/p10-manual-record.test.ts | manual Windows TTY record a single step observed as 'no' makes it FAIL; one unanswered step keeps it NOT TESTED | PASS |
| tests/audit/p10-manual-record.test.ts | manual Windows TTY record a completely filled record with the exact attestation computes PASS (shape check only; this test does not claim any operator ran it) | PASS |
| tests/audit/p2-signatures-nonces.test.ts | P2 signatures / digest S-A (verified): local digest equals the Safe's on-chain digest across unusual field combinations | PASS |
| tests/audit/p2-signatures-nonces.test.ts | P2 signatures / digest S-B (verified): the same owner signature twice never counts twice (off-chain and on-chain) | PASS |
| tests/audit/p2-signatures-nonces.test.ts | P2 signatures / digest S-C (verified): high-s twin of a valid signature does not let one owner satisfy two quorum slots | PASS |
| tests/audit/p2-signatures-nonces.test.ts | P2 signatures / digest S-D (verified): contract-signature (v=0), approved-hash (v=1) and eth_sign (v>30) signature types are NOT silently counted by the off-chain validator | PASS |
| tests/audit/p2-signatures-nonces.test.ts | P2 nonces N-A (verified): executed transaction cannot be replayed | PASS |
| tests/audit/p2-signatures-nonces.test.ts | P2 nonces N-B (verified): two proposals with the same nonce: executing one invalidates the other | PASS |
| tests/audit/p2-signatures-nonces.test.ts | P2 nonces N-C (verified): a transaction signed for nonce+1 cannot jump the queue; after nonce n executes it becomes valid | PASS |
| tests/audit/p2-signatures-nonces.test.ts | P2 nonces N-D (verified): on-chain nonce increments by exactly one per executed transaction | PASS |
| tests/audit/p2-signatures-nonces.test.ts | P2 bytecode provenance B-A (verified): fixture code hashes equal the hashes published in @safe-global/safe-deployments (independent of the RPC used to fetch) | PASS |
| tests/audit/p3-decoder-hardware-evidence.test.ts | P3 decoder / policy D-A: a CALL to an arbitrary contract exposing a multiSend(bytes) selector must NOT be decoded as a benign MultiSend | PASS |
| tests/audit/p3-decoder-hardware-evidence.test.ts | P3 decoder / policy D-B: a permit() call (an allowance grant) is flagged by default policy | PASS |
| tests/audit/p3-decoder-hardware-evidence.test.ts | P3 decoder / policy D-C: near-unlimited approvals (>= 2^255) are flagged UNLIMITED_ALLOWANCE and high risk | PASS |
| tests/audit/p3-decoder-hardware-evidence.test.ts | P3 decoder / policy D-D (verified): increaseAllowance and other unknown selectors are flagged by policy | PASS |
| tests/audit/p3-decoder-hardware-evidence.test.ts | P3 hardware adapter H-A: a transport error (not an 'unsupported' error) must NOT trigger a silent downgrade to blind hash signing | PASS |
| tests/audit/p3-decoder-hardware-evidence.test.ts | P3 hardware adapter H-B: without allowBlindHash the ORIGINAL error is reported, not a misleading 'blind signing refused' | PASS |
| tests/audit/p3-decoder-hardware-evidence.test.ts | P3 evidence generation E-A: evidence records carry the git commit (and dirty flag) that produced them | PASS |
| tests/audit/p3-decoder-hardware-evidence.test.ts | P3 evidence generation E-B: URLs (which may embed API keys) are redacted before error text is stored in evidence | PASS |
| tests/audit/p3-decoder-hardware-evidence.test.ts | P3 evidence generation E-B2: writeRecord redacts URL path secrets inside any stored field | PASS |
| tests/audit/p3-decoder-hardware-evidence.test.ts | P3 evidence generation E-C: a CusTest whose registered cases did not all run cannot be recorded as PASS | PASS |
| tests/audit/p4-safe-3of5-validation.test.ts | Safe 3/5 (local anvil) 10-step validation 1. Safe infrastructure installed: code hashes equal the published canonical hashes | PASS |
| tests/audit/p4-safe-3of5-validation.test.ts | Safe 3/5 (local anvil) 10-step validation 2. five independent owners: distinct addresses and keys, none is the Safe, deployer or token | PASS |
| tests/audit/p4-safe-3of5-validation.test.ts | Safe 3/5 (local anvil) 10-step validation 3-5. Safe exists; owners and threshold verified ON-CHAIN through an independent contract binding | PASS |
| tests/audit/p4-safe-3of5-validation.test.ts | Safe 3/5 (local anvil) 10-step validation 6-10. propose, sign with 3 owners, verify signatures, execute, verify final state | PASS |
| tests/audit/p4-safe-3of5-validation.test.ts | negative cases: each must leave balances and nonce unchanged N1 two signatures do not reach the quorum | PASS |
| tests/audit/p4-safe-3of5-validation.test.ts | negative cases: each must leave balances and nonce unchanged N2 a non-owner signature is rejected and does not complete a 2+1 quorum | PASS |
| tests/audit/p4-safe-3of5-validation.test.ts | negative cases: each must leave balances and nonce unchanged N3 signatures over modified data (recipient, amount) are rejected | PASS |
| tests/audit/p4-safe-3of5-validation.test.ts | negative cases: each must leave balances and nonce unchanged N4 an incorrect nonce is rejected (too high and too low) | PASS |
| tests/audit/p5-gas-measure.test.ts | gas measurement (local anvil) measures the operations of the Amoy plan | PASS |
| tests/audit/p6-phase3-regression.test.ts | P6 policy additions batch size is bounded (default 25, configurable) | PASS |
| tests/audit/p6-phase3-regression.test.ts | P6 policy additions zero-amount transfers (address poisoning) are refused unless allowed | PASS |
| tests/audit/p6-phase3-regression.test.ts | P6 policy additions when approvals are allowed, an approval cap applies (and unlimited stays flagged only when approvals are NOT allowed) | PASS |
| tests/audit/p6-phase3-regression.test.ts | P6 policy additions an inner DELEGATECALL inside a known MultiSend is still flagged (regression) | PASS |
| tests/audit/p6-phase3-regression.test.ts | P6 every send point refuses an unguarded provider installSafeInfra, fundLocal, deployLabSafe and connectLabSafe throw NetworkGuardError | PASS |
| tests/audit/p7-source-hygiene.test.ts | P7 source hygiene no tracked source/doc file contains control characters other than tab, LF and CR | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 CALL vs DELEGATECALL DELEGATECALL is refused by default for any target | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 CALL vs DELEGATECALL even when DELEGATECALL is allowed, an arbitrary target is NOT (only an allow-listed target such as the canonical MultiSend) | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 CALL vs DELEGATECALL an explicit delegate-call allow-list is honoured and case-insensitive | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management addOwnerWithThreshold: flagged by default and decoded as high/critical risk | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management addOwnerWithThreshold: the same selector sent to a NON-Safe address is critical (spoofed admin call) | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management removeOwner: flagged by default and decoded as high/critical risk | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management removeOwner: the same selector sent to a NON-Safe address is critical (spoofed admin call) | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management swapOwner: flagged by default and decoded as high/critical risk | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management swapOwner: the same selector sent to a NON-Safe address is critical (spoofed admin call) | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management changeThreshold: flagged by default and decoded as high/critical risk | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management changeThreshold: the same selector sent to a NON-Safe address is critical (spoofed admin call) | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management enableModule: flagged by default and decoded as high/critical risk | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management enableModule: the same selector sent to a NON-Safe address is critical (spoofed admin call) | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management disableModule: flagged by default and decoded as high/critical risk | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management disableModule: the same selector sent to a NON-Safe address is critical (spoofed admin call) | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management setGuard: flagged by default and decoded as high/critical risk | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management setGuard: the same selector sent to a NON-Safe address is critical (spoofed admin call) | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management setModuleGuard: flagged by default and decoded as high/critical risk | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management setModuleGuard: the same selector sent to a NON-Safe address is critical (spoofed admin call) | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management setFallbackHandler: flagged by default and decoded as high/critical risk | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management setFallbackHandler: the same selector sent to a NON-Safe address is critical (spoofed admin call) | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management enableModule: still refused when generic admin operations are allowed (modules/guards/fallback bypass or brick the quorum) | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management setGuard: still refused when generic admin operations are allowed (modules/guards/fallback bypass or brick the quorum) | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management setModuleGuard: still refused when generic admin operations are allowed (modules/guards/fallback bypass or brick the quorum) | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management setFallbackHandler: still refused when generic admin operations are allowed (modules/guards/fallback bypass or brick the quorum) | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 modules, guards, fallback handler and owner management owner/threshold management passes when generic admin is allowed (no module/guard rule) | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 allowances, zero transfers, batches (regression) approve is refused by default; unlimited/near-unlimited flagged; increaseAllowance is unknown | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 allowances, zero transfers, batches (regression) native value attached to a NON-ETH call (token.transfer / approve / admin / unknown with msg.value) is refused | PASS |
| tests/audit/p8-policy-completeness.test.ts | P8 allowances, zero transfers, batches (regression) zero-amount transfer refused; transfer to a non-allow-listed recipient refused | PASS |
| tests/audit/p9-recovery-independent.test.ts | P9 the 10 three-of-five combinations covers exactly C(5,3)=10 distinct subsets, each validated off-chain AND on-chain, for a correct Safe 3/5 (PASS) | PASS |
| tests/audit/p9-recovery-independent.test.ts | P9 threshold must be EXACTLY 3 a Safe with the right owners but threshold 2 is NOT recorded as PASS (3 signatures also satisfy a 2-of-5) | PASS |
| tests/audit/p9-recovery-independent.test.ts | P9 threshold must be EXACTLY 3 threshold 4 or 5: three signatures are insufficient => FAIL | PASS |
| tests/audit/p9-recovery-independent.test.ts | P9 threshold must be EXACTLY 3 threshold 1 and threshold 3 with an extra (6th) owner are FAIL | PASS |
| tests/audit/p9-recovery-independent.test.ts | P9 nonce a view-only check leaves the Safe nonce unchanged and reports it; an executed check advances it by exactly one | PASS |
| tests/audit/p9-recovery-independent.test.ts | P9 nonce an inconsistent nonce (changed during a view-only check, or not advanced after an execution) is FAIL | PASS |
| tests/audit/p9-recovery-independent.test.ts | P9 no key material in what the check returns the result object contains addresses and booleans only (no private keys, no signatures) | PASS |
| tests/eip712/safeTx.test.ts | TEST-004/005 SafeTx EIP-712 positive domain separator and digest equal the Safe's own on-chain values and the SDK hash | PASS |
| tests/eip712/safeTx.test.ts | TEST-004/005 SafeTx EIP-712 positive signature recovers the owner and the Safe accepts it | PASS |
| tests/eip712/safeTx.test.ts | TEST-004/005 SafeTx EIP-712 positive typed data carries exactly the expected domain fields and primary type | PASS |
| tests/eip712/safeTx.test.ts | TEST-005/013 EIP-712 negative cases N1 wrong chain id is rejected | PASS |
| tests/eip712/safeTx.test.ts | TEST-005/013 EIP-712 negative cases N2 signature made for a different Safe (same owners) is rejected | PASS |
| tests/eip712/safeTx.test.ts | TEST-005/013 EIP-712 negative cases N3 wrong verifying contract (token address) is rejected | PASS |
| tests/eip712/safeTx.test.ts | TEST-005/013 EIP-712 negative cases N4 wrong primary type / type name is rejected | PASS |
| tests/eip712/safeTx.test.ts | TEST-005/013 EIP-712 negative cases N4b changed field order/type in the struct is rejected | PASS |
| tests/eip712/safeTx.test.ts | TEST-005/013 EIP-712 negative cases N5 data modified after signing (recipient / amount) is rejected | PASS |
| tests/eip712/safeTx.test.ts | TEST-005/013 EIP-712 negative cases N6 incorrect nonce is rejected | PASS |
| tests/eip712/safeTx.test.ts | TEST-005/013 EIP-712 negative cases N7 non-owner signature over the correct digest is rejected | PASS |
| tests/eip712/safeTx.test.ts | TEST-005/013 EIP-712 negative cases N8 tampered signature bytes are rejected | PASS |
| tests/eip712/safeTx.test.ts | ERC-20 Permit is a DIFFERENT EIP-712 signature from SafeTx permit domain/type differ from SafeTx and the permit works on the token only | PASS |
| tests/eip712/safeTx.test.ts | ERC-20 Permit is a DIFFERENT EIP-712 signature from SafeTx a SafeTx signature is not valid as a permit | PASS |
| tests/hardware/adapters.test.ts | hardware adapters (plumbing, fake vendor clients) software lab signer is explicitly NOT hardware | PASS |
| tests/hardware/adapters.test.ts | hardware adapters (plumbing, fake vendor clients) without a client, every adapter fails closed and simulates nothing | PASS |
| tests/hardware/adapters.test.ts | hardware adapters (plumbing, fake vendor clients) ledger: strips m/, adds EIP712Domain, verifies recovered signer | PASS |
| tests/hardware/adapters.test.ts | hardware adapters (plumbing, fake vendor clients) ledger: hash-only fallback is refused unless explicitly allowed, and is flagged when used | PASS |
| tests/hardware/adapters.test.ts | hardware adapters (plumbing, fake vendor clients) ledger: user rejection is not retried as blind-hash | PASS |
| tests/hardware/adapters.test.ts | hardware adapters (plumbing, fake vendor clients) a signature from the wrong key is rejected even if the vendor client 'succeeds' | PASS |
| tests/hardware/adapters.test.ts | hardware adapters (plumbing, fake vendor clients) trezor: maps result envelope; failures and rejections surface; signer verified | PASS |
| tests/hardware/adapters.test.ts | hardware adapters (plumbing, fake vendor clients) keystone: request/response ids must match; signature verified | PASS |
| tests/hardware/adapters.test.ts | hardware adapters (plumbing, fake vendor clients) expectedAddress is REQUIRED: no adapter trusts the address reported by the device itself | PASS |
| tests/hardware/matrix.test.ts | hardware matrix covers 4 devices x all checks and every entry is NOT TESTED with no hardware validation | PASS |
| tests/hardware/matrix.test.ts | hardware matrix refuses PASS/FAIL without complete device evidence | PASS |
| tests/hardware/matrix.test.ts | hardware matrix refuses evidence that describes a software/mock signer | PASS |
| tests/hardware/matrix.test.ts | hardware matrix accepts operator-supplied evidence (shape check only; no device is claimed by this test) | PASS |
| tests/hardware/ownership.test.ts | device-to-owner binding (R-03) a device that derives the expected owner address, with that owner on the Safe, signs | PASS |
| tests/hardware/ownership.test.ts | device-to-owner binding (R-03) a self-consistent device for the WRONG key is refused even though its signature matches its own reported address | PASS |
| tests/hardware/ownership.test.ts | device-to-owner binding (R-03) an expected owner that is not on the Safe is refused (even if the device matches it) | PASS |
| tests/hardware/ownership.test.ts | device-to-owner binding (R-03) a removed owner (no longer in the on-chain list) is refused; case-insensitive addresses accepted; invalid address refused | PASS |
| tests/hardware/ownership.test.ts | device-to-owner binding (R-03) the derivation path reaches the device (a different path yields a different address and is refused) | PASS |
| tests/hardware/ownership.test.ts | device-to-owner binding (R-03) none of this validates hardware: every physical check in the matrix is still NOT TESTED | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: GO path GO with two healthy providers; sends nothing; only read-only methods used; chain head unchanged | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: GO path deployer funding check (C11): passes when funded and consistent, fails when unfunded | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: every discrepancy is NO-GO (fail-safe) same endpoint twice is not independent | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: every discrepancy is NO-GO (fail-safe) two endpoints of the same operator domain are not independent (remote naming rule) | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: every discrepancy is NO-GO (fail-safe) secondary on another chain id (31337) is rejected | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: every discrepancy is NO-GO (fail-safe) unreachable secondary | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: every discrepancy is NO-GO (fail-safe) a provider that accepts the connection but never answers times out instead of hanging | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: every discrepancy is NO-GO (fail-safe) providers with different histories (block hash mismatch at the same height) | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: every discrepancy is NO-GO (fail-safe) providers whose block numbers diverge beyond the tolerance | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: every discrepancy is NO-GO (fail-safe) an EVM without MCOPY (shanghai) is rejected | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: every discrepancy is NO-GO (fail-safe) a Safe contract with different (or missing) code on one provider | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: every discrepancy is NO-GO (fail-safe) a lying provider that reports Polygon Mainnet (0x89) is rejected by the guard | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: every discrepancy is NO-GO (fail-safe) production-looking URLs and URLs with embedded credentials are refused before any request | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: every discrepancy is NO-GO (fail-safe) stale tip (provider far behind the local clock) and excessive gas price are rejected | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: no-send guarantee the read-only allow-list contains no sending, signing or state-changing method | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: no-send guarantee the probe init code uses MCOPY (0x5e) and cannot write state or call out | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: eth_feeHistory (C10) is exercised by the GO path and uses the eth_feeHistory method | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: eth_feeHistory (C10) a provider reporting a different fee history is NO-GO (and only C10 fails) | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: eth_feeHistory (C10) malformed, zero or out-of-range fee history is NO-GO | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: transient provider errors recovers from a few transient 408s (bounded retry) and still reaches GO | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: transient provider errors also recovers from HTTP 429 and 503 whose message does not contain the word 'timeout' | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: transient provider errors a non-transient provider error (HTTP 400 invalid request) is NOT retried | PASS |
| tests/preflight/amoy-preflight.test.ts | amoy preflight: transient provider errors a persistent failure is still NO-GO after the retries are exhausted | PASS |
| tests/safe/safe-3of5.test.ts | TEST-003 Safe 3/5 setup installed infra matches canonical Amoy bytecode hashes | PASS |
| tests/safe/safe-3of5.test.ts | TEST-003 Safe 3/5 setup deployed Safe address equals predicted address and has code | PASS |
| tests/safe/safe-3of5.test.ts | TEST-003 Safe 3/5 setup has exactly 5 distinct owners and threshold 3 | PASS |
| tests/safe/safe-3of5.test.ts | TEST-003 Safe 3/5 setup owners are independent (no shared address, deployer is not an owner) | PASS |
| tests/safe/safe-flow.test.ts | Safe 3/5 proposal -> signatures -> validation -> execution 2 of 5 signatures are rejected both off-chain and on-chain, and execution reverts | PASS |
| tests/safe/safe-flow.test.ts | Safe 3/5 proposal -> signatures -> validation -> execution 3 of 5 valid signatures validate off-chain and on-chain and execute the ERC-20 transfer | PASS |
| tests/safe/safe-flow.test.ts | Safe 3/5 proposal -> signatures -> validation -> execution a signature from a non-owner is detected and does not count toward the threshold | PASS |
| tests/security/keygen-runtime.test.ts | keygen CLI refuses weak passphrases, raw-key environments, local chain, and non-ignored directories; creates nothing | PASS |
| tests/security/keygen-runtime.test.ts | keygen CLI generates 1 deployer + 5 owners at default strength, prints addresses only, never a key or the passphrase | PASS |
| tests/security/keygen-runtime.test.ts | labRuntime on chain 80002 (local anvil reporting 80002) fails closed: no acknowledgement, wrong acknowledgement, raw-key env, non-ignored dir, wrong passphrase | PASS |
| tests/security/keygen-runtime.test.ts | labRuntime on chain 80002 (local anvil reporting 80002) refuses a mainnet configuration before touching any key | PASS |
| tests/security/keygen-runtime.test.ts | labRuntime on chain 80002 (local anvil reporting 80002) succeeds only with the right passphrase AND acknowledged address; returns the keystore keys on a verified chain 80002 | PASS |
| tests/security/keys.test.ts | K1 insecure keys are rejected hardcoded public-address list equals the derivation of the well-known dev accounts | PASS |
| tests/security/keys.test.ts | K1 insecure keys are rejected all ten well-known Anvil/Hardhat private keys are refused | PASS |
| tests/security/keys.test.ts | K1 insecure keys are rejected zero, tiny, repeated-byte and low-entropy placeholder keys are refused; a random key passes | PASS |
| tests/security/keys.test.ts | K2 passphrase policy rejects missing, short, placeholder, low-variety and key-like passphrases | PASS |
| tests/security/keys.test.ts | K3 environment is fail-closed on raw keys and production variables aborts when raw key material or production-looking variables exist | PASS |
| tests/security/keys.test.ts | K3 environment is fail-closed on raw keys and production variables passes on a clean environment, ignoring empty values | PASS |
| tests/security/keys.test.ts | K4 .env files may not hold secrets refuses a .env with a passphrase or raw key and leaves the environment untouched | PASS |
| tests/security/keys.test.ts | K4 .env files may not hold secrets loads harmless variables; existing environment values win | PASS |
| tests/security/keys.test.ts | K5 encrypted keystore creates 1 deployer + 5 owners, encrypted at rest, addresses only in the manifest, never overwrites | PASS |
| tests/security/keys.test.ts | K5 encrypted keystore refuses weak KDF unless explicitly allowed; refuses a wrong passphrase without leaking anything | PASS |
| tests/security/keys.test.ts | K5 encrypted keystore rejects imported keys (no lab marker), wrong network, swapped roles and tampered manifest | PASS |
| tests/security/keys.test.ts | K5 encrypted keystore DEFAULT strength: ethers' default scrypt N equals MIN_SCRYPT_N and a default-strength key loads without the weak-KDF flag | PASS |
| tests/security/keys.test.ts | K6 deployer acknowledgement requires the operator to state the funded deployer address | PASS |
| tests/security/keys.test.ts | K7 secrets never reach logs or evidence registered passphrases and keys are redacted case-insensitively, URLs keep only the host | PASS |
| tests/security/keys.test.ts | K7 secrets never reach logs or evidence the evidence writer refuses a record containing a registered secret | PASS |
| tests/security/networkGuard.test.ts | network guard allows 31337 and 80002 | PASS |
| tests/security/networkGuard.test.ts | network guard blocks Polygon Mainnet 137 in every representation | PASS |
| tests/security/networkGuard.test.ts | network guard blocks Ethereum mainnet and unknown chains (fail-closed) | PASS |
| tests/security/networkGuard.test.ts | network guard rejects production-looking RPC URLs | PASS |
| tests/security/networkGuard.test.ts | network guard accepts local and Amoy RPC URLs; rejects remote http | PASS |
| tests/security/networkGuard.test.ts | network guard loadLabConfig refuses mainnet config and missing config | PASS |
| tests/security/owners-recovery.test.ts | O1 evaluateRecovery: PASS only when EVERYTHING checks out has exactly 10 three-of-five subsets | PASS |
| tests/security/owners-recovery.test.ts | O1 evaluateRecovery: PASS only when EVERYTHING checks out complete and consistent => PASS | PASS |
| tests/security/owners-recovery.test.ts | O1 evaluateRecovery: PASS only when EVERYTHING checks out a missing/unrecoverable owner is FAIL | PASS |
| tests/security/owners-recovery.test.ts | O1 evaluateRecovery: PASS only when EVERYTHING checks out any address mismatch (manifest or on-chain) or duplicate is FAIL | PASS |
| tests/security/owners-recovery.test.ts | O1 evaluateRecovery: PASS only when EVERYTHING checks out a failing signing subset (off-chain or on-chain) is FAIL | PASS |
| tests/security/owners-recovery.test.ts | O1 evaluateRecovery: PASS only when EVERYTHING checks out an INCOMPLETE recovery is NOT TESTED, never PASS (no Safe, no signing, or too few subsets) | PASS |
| tests/security/owners-recovery.test.ts | O1 evaluateRecovery: PASS only when EVERYTHING checks out removing ANY single ingredient from a passing input never yields PASS (mutation sweep) | PASS |
| tests/security/owners-recovery.test.ts | O2 owners survive a process restart (3-of-5 still signs) process 1: keygen; process 2: create the Safe with the persisted owners | PASS |
| tests/security/owners-recovery.test.ts | O2 owners survive a process restart (3-of-5 still signs) process 3 (fresh): recovers all 5 owners, all 10 three-of-five subsets sign off-chain and on-chain => PASS, no tx sent | PASS |
| tests/security/owners-recovery.test.ts | O2 owners survive a process restart (3-of-5 still signs) process 4 (fresh, --execute on the LOCAL chain): a recovered 3-of-5 set executes and the Safe nonce advances by one | PASS |
| tests/security/owners-recovery.test.ts | O2 owners survive a process restart (3-of-5 still signs) --execute is refused against a non-loopback RPC (before any network call) | PASS |
| tests/security/owners-recovery.test.ts | O3 an incomplete or wrong recovery is NEVER recorded as PASS no Safe address => NOT TESTED (exit 2) | PASS |
| tests/security/owners-recovery.test.ts | O3 an incomplete or wrong recovery is NEVER recorded as PASS wrong passphrase => FAIL, nothing recovered, passphrase not leaked | PASS |
| tests/security/owners-recovery.test.ts | O3 an incomplete or wrong recovery is NEVER recorded as PASS a missing owner file => FAIL | PASS |
| tests/security/owners-recovery.test.ts | O3 an incomplete or wrong recovery is NEVER recorded as PASS a corrupted owner keystore => FAIL | PASS |
| tests/security/owners-recovery.test.ts | O3 an incomplete or wrong recovery is NEVER recorded as PASS keys recover fine but the Safe belongs to OTHER owners => FAIL (never PASS) | PASS |
| tests/security/owners-recovery.test.ts | O3 an incomplete or wrong recovery is NEVER recorded as PASS the pristine keystore still recovers afterwards (the previous failures changed nothing) | PASS |
| tests/security/passphrase-corruption.test.ts | R1 passphrase is requested at run time and never persisted interactive mode: prompts on the output stream, never echoes the typed text, ignores and removes the environment variable | PASS |
| tests/security/passphrase-corruption.test.ts | R1 passphrase is requested at run time and never persisted creation mode asks twice and refuses a mismatch | PASS |
| tests/security/passphrase-corruption.test.ts | R1 passphrase is requested at run time and never persisted non-interactive: uses the environment variable only when there is no terminal, then removes it; fails closed when absent | PASS |
| tests/security/passphrase-corruption.test.ts | R1 passphrase is requested at run time and never persisted weak, placeholder or empty passphrases are refused in both modes and the variable is still scrubbed | PASS |
| tests/security/passphrase-corruption.test.ts | R1 passphrase is requested at run time and never persisted end of input before a passphrase is entered is an error, not an empty passphrase | PASS |
| tests/security/passphrase-corruption.test.ts | R1 passphrase is requested at run time and never persisted no key file or manifest ever contains the passphrase, and the keystore code never writes it anywhere | PASS |
| tests/security/passphrase-corruption.test.ts | R2 keystore corruption is always rejected cleanly (no crash, no key material in the error) rejects: empty file | PASS |
| tests/security/passphrase-corruption.test.ts | R2 keystore corruption is always rejected cleanly (no crash, no key material in the error) rejects: not JSON | PASS |
| tests/security/passphrase-corruption.test.ts | R2 keystore corruption is always rejected cleanly (no crash, no key material in the error) rejects: truncated JSON | PASS |
| tests/security/passphrase-corruption.test.ts | R2 keystore corruption is always rejected cleanly (no crash, no key material in the error) rejects: binary garbage | PASS |
| tests/security/passphrase-corruption.test.ts | R2 keystore corruption is always rejected cleanly (no crash, no key material in the error) rejects: flipped ciphertext | PASS |
| tests/security/passphrase-corruption.test.ts | R2 keystore corruption is always rejected cleanly (no crash, no key material in the error) rejects: flipped MAC | PASS |
| tests/security/passphrase-corruption.test.ts | R2 keystore corruption is always rejected cleanly (no crash, no key material in the error) rejects: changed version | PASS |
| tests/security/passphrase-corruption.test.ts | R2 keystore corruption is always rejected cleanly (no crash, no key material in the error) rejects: missing Crypto section | PASS |
| tests/security/passphrase-corruption.test.ts | R2 keystore corruption is always rejected cleanly (no crash, no key material in the error) rejects: different cipher | PASS |
| tests/security/passphrase-corruption.test.ts | R2 keystore corruption is always rejected cleanly (no crash, no key material in the error) rejects: changed salt | PASS |
| tests/security/passphrase-corruption.test.ts | R2 keystore corruption is always rejected cleanly (no crash, no key material in the error) rejects: changed address | PASS |
| tests/security/passphrase-corruption.test.ts | R2 keystore corruption is always rejected cleanly (no crash, no key material in the error) rejects: lab marker removed | PASS |
| tests/security/passphrase-corruption.test.ts | R2 keystore corruption is always rejected cleanly (no crash, no key material in the error) rejects a missing key file and a corrupt or incomplete manifest | PASS |
| tests/security/rpc-swap.test.ts | network guard against a swapped / lying RPC rejects at connect when the RPC reports Polygon Mainnet (0x89) although config says local | PASS |
| tests/security/rpc-swap.test.ts | network guard against a swapped / lying RPC rejects at connect when the RPC reports an unknown chain | PASS |
| tests/security/rpc-swap.test.ts | network guard against a swapped / lying RPC blocks a raw transaction if the RPC switches to chain 137 AFTER connecting; the tx never reaches the node | PASS |
| tests/security/rpc-swap.test.ts | network guard against a swapped / lying RPC config refuses mainnet chain id and production-looking endpoints before any network call | PASS |
| tests/unit/evidence-summary.test.ts | evidence summary missing records count as NOT TESTED, never silently PASS | PASS |
| tests/unit/evidence-summary.test.ts | evidence summary a FAIL in any sub-record makes the test FAIL; automated PASS never makes it complete without hardware | PASS |
| tests/unit/evidence-summary.test.ts | evidence summary hardware status comes only from the matrix (PARTIAL when some devices/checks pass) | PASS |
| tests/unit/evidence-summary.test.ts | evidence summary refuses to write reports when a record contains sensitive-looking data | PASS |
| tests/unit/evidence-summary.test.ts | evidence summary scanner: flags keys/PEM/credentials, allows hashes and booleans | PASS |
| tests/unit/evidence-summary.test.ts | evidence summary summary json is parseable and carries the scope statement | PASS |

</details>

## Requisitos de la Fase 3 (segunda pasada) y su estado real

| Req | Requisito | Archivos de prueba | Tests | PASS | FAIL | Estado | Pendiente / manual |
|---|---|---|---|---|---|---|---|
| F3-1a | Sin LAB_FUNDER_PRIVATE_KEY en claro; keystores JSON v3 cifrados | tests/security/keys.test.ts<br>tests/security/keygen-runtime.test.ts | 20 | 20 | 0 | PASS (automatizado) | — |
| F3-1b | Passphrase solicitada en tiempo de ejecución, sin guardarla (archivos, entorno, evidencias) | tests/security/passphrase-corruption.test.ts | 19 | 19 | 0 | PASS (automatizado) | El prompt oculto en una terminal real (TTY de Windows) NO se ha probado: solo con flujos simulados. |
| F3-1c | Cifrado, descifrado, contraseña incorrecta, corrupción y recuperación entre procesos | tests/security/keys.test.ts<br>tests/security/passphrase-corruption.test.ts<br>tests/security/owners-recovery.test.ts | 51 | 51 | 0 | PASS (automatizado) | — |
| F3-2 | Owners: persistencia cifrada, solo direcciones en evidencias, recuperación entre ejecuciones, 3 de 5 tras reiniciar, recuperación incompleta nunca PASS | tests/security/owners-recovery.test.ts | 17 | 17 | 0 | PASS (automatizado) | — |
| F3-3 | Preflight Amoy: 2 proveedores, chain id, bloque, bytecode, hashes Safe, MCOPY, gas y fee history, abortar ante inconsistencias, sin transacciones | tests/preflight/amoy-preflight.test.ts | 23 | 23 | 0 | PASS (automatizado) | Ejecución real contra Amoy: ver sección de preflight real (solo lectura). |
| F3-4 | Hardware: expectedAddress obligatorio, dispositivo = propietario esperado, firma no válida solo por coincidir con la dirección del dispositivo | tests/hardware/adapters.test.ts<br>tests/hardware/ownership.test.ts | 15 | 15 | 0 | PASS (automatizado) | Dispositivos físicos: NOT TESTED (56/56). |
| F3-5 | Motor de políticas: allowances, importe cero, batches, CALL/DELEGATECALL, modules y guards | tests/audit/p3-decoder-hardware-evidence.test.ts<br>tests/audit/p6-phase3-regression.test.ts<br>tests/audit/p8-policy-completeness.test.ts<br>tests/cus002/b-batch-admin.test.ts<br>tests/cus002/c-modules-manipulation.test.ts | 54 | 54 | 0 | PASS (automatizado) | — |
| F35-4 | Fase 3.5: recuperación del Safe (10 combinaciones 3-de-5, threshold exacto 3, nonce, sin fugas) | tests/audit/p9-recovery-independent.test.ts<br>tests/security/owners-recovery.test.ts | 24 | 24 | 0 | PASS (automatizado) | — |
| F35-3 | Fase 3.5: registro manual Windows TTY (no puede ser PASS sin operador) | tests/audit/p10-manual-record.test.ts | 5 | 5 | 0 | PASS (automatizado) | El test manual en una terminal real de Windows: NOT TESTED hasta que el operador lo ejecute (docs/WINDOWS_TTY_MANUAL_TEST.md). |
| F3-7 | Regresión de red y evidencias | tests/security/networkGuard.test.ts<br>tests/security/rpc-swap.test.ts<br>tests/audit/p1-guard.test.ts<br>tests/unit/evidence-summary.test.ts<br>tests/audit/p7-source-hygiene.test.ts | 23 | 23 | 0 | PASS (automatizado) | — |

## Preflight real de Polygon Amoy (solo lectura, sin transacciones)

- `amoy-preflight-2026-11-30T19-37-37-380Z.json`: **NO-GO** (7/9 checks PASS; fallidos: C06, C09; transacciones enviadas: 0; proveedores: polygon-amoy-bor-rpc.publicnode.com + polygon-amoy.drpc.org).
- `amoy-preflight-2026-11-30T19-38-58-236Z.json`: **GO** (9/9 checks PASS; fallidos: ninguno; transacciones enviadas: 0; proveedores: polygon-amoy-bor-rpc.publicnode.com + polygon-amoy.drpc.org).
- `amoy-preflight-2026-11-30T19-52-07-883Z.json`: **GO** (9/9 checks PASS; fallidos: ninguno; transacciones enviadas: 0; proveedores: polygon-amoy-bor-rpc.publicnode.com + polygon-amoy.gateway.tenderly.co).
- `amoy-preflight-2026-12-01T17-23-47-051Z.json`: **GO** (10/10 checks PASS; fallidos: ninguno; transacciones enviadas: 0; proveedores: polygon-amoy-bor-rpc.publicnode.com + polygon-amoy.gateway.tenderly.co).
# Fase 3.6 — reproducibilidad y ejecución actual

| Área | Estado | Evidencia / limitación |
|---|---|---|
| Safe cinco owners / threshold 3 / 10 subconjuntos / owners on-chain / nonce / EIP-712 | **REPORTED** en ejecuciones previas; **BLOCKED** al reproducir | `npx vitest run tests/audit/p9-recovery-independent.test.ts tests/security/owners-recovery.test.ts tests/eip712/safeTx.test.ts` no inició: `anvil` no está disponible en `~/.foundry/bin`; la configuración levanta Anvil en `globalSetup`. No se usó RPC público. |
| Recuperación entre procesos | **REPORTED** | Las pruebas existentes incluyen keygen, proceso nuevo de recuperación y un `--execute` solo local. No ejecutado en Fase 3.6 por falta de Anvil. |
| Slither | **BLOCKED** | `npm run audit:slither` conserva stdout/stderr y códigos. En este host `spawnSync slither` falla `ENOENT`; proceso `null`, wrapper 127. No es evidencia del origen del 127 histórico ni de los 11 resultados. |
| Escáner de secretos | **VERIFIED** | Ejecutado sobre objetos locales; evidencia asociada al campo `head` de `secret-history-scan.json`. Escalares secp256k1 válidos siempre requieren triage; posibles falsos positivos por hashes. |
| Mythril con timeout ampliado | **BLOCKED** | No disponible por daemon Docker inaccesible. No declarar exhaustivo TestToken/TestBatch hasta terminar análisis sin timeout. |
| TypeScript | **VERIFIED** | `npm run typecheck` pasó después de los cambios. |
