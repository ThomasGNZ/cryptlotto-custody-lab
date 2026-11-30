# Matriz de trazabilidad: Documento 11 (TEST-001 a TEST-018)

Generada automáticamente por `scripts/generate-traceability.ts` el 2026-11-30T19:13:15.712Z a partir de los registros reales de `evidence/test-results/`.

> **Regla:** el estado sale solo del registro de evidencia. Que exista un archivo de prueba no implica PASS. Los IDs no se han renumerado. Los resultados son de laboratorio (anvil local, wallets de software); **no son validación de hardware**.

| ID | Implementación | Test | Tipo | Estado real (automatizado) | Hardware | Dependencia de hardware | Evidencia |
|---|---|---|---|---|---|---|---|
| TEST-001 | — | — | no definido (texto del Documento 11 no proporcionado) | NOT TESTED (sin implementación) | NOT TESTED | No determinable | ninguna |
| TEST-002 | — | — | no definido (texto del Documento 11 no proporcionado) | NOT TESTED (sin implementación) | NOT TESTED | No determinable | ninguna |
| TEST-003 | src/safe/labSafe.ts<br>src/safe/localInfra.ts | tests/cus002/a-basic.test.ts<br>tests/safe/safe-3of5.test.ts<br>tests/audit/p4-safe-3of5-validation.test.ts | automatizada, anvil local, wallets de software | PASS | NOT TESTED | Sí (HW-01) | TEST-003.json (sha256 07a7374b9377…, PASS, commit 33c07768+dirty) |
| TEST-004 | src/eip712/safeTx.ts<br>src/safe/proposal.ts | tests/cus002/a-basic.test.ts<br>tests/eip712/safeTx.test.ts | automatizada, anvil local, wallets de software | PASS | NOT TESTED | Sí (HW-02) | TEST-004.json (sha256 88e2ec2546db…, PASS, commit 33c07768+dirty) |
| TEST-005 | src/eip712/safeTx.ts | tests/cus002/a-basic.test.ts<br>tests/eip712/safeTx.test.ts | automatizada, anvil local (casos negativos on-chain) | PASS | NOT TESTED | Sí (HW-03) | TEST-005.json (sha256 32e7945cde7c…, PASS, commit 33c07768+dirty) |
| TEST-006 | src/safe/proposal.ts<br>src/decoder/decode.ts<br>src/security/txPolicy.ts | tests/cus002/a-basic.test.ts<br>tests/safe/safe-flow.test.ts | automatizada, anvil local | PASS | NOT TESTED | Sí (HW-04) | TEST-006.json (sha256 d750a2f43f23…, PASS, commit 33c07768+dirty) |
| TEST-007 | src/decoder/decode.ts<br>src/security/txPolicy.ts | tests/cus002/a-basic.test.ts | automatizada, anvil local (negativa) | PASS | NOT TESTED | Sí (HW-05) | TEST-007.json (sha256 43d9e6ede355…, PASS, commit 33c07768+dirty) |
| TEST-008 | contracts/TestBatch.sol<br>src/decoder/decode.ts | tests/cus002/b-batch-admin.test.ts<br>test/TestBatch.t.sol | automatizada, anvil local + Foundry | PASS | NOT TESTED | Sí (HW-06) | TEST-008.json (sha256 aa945e34eac1…, PASS, commit 33c07768+dirty) |
| TEST-009 | src/decoder/decode.ts<br>src/safe/labSafe.ts | tests/cus002/b-batch-admin.test.ts | automatizada, anvil local | PASS | NOT TESTED | Sí (HW-07) | TEST-009.json (sha256 76baf93cf453…, PASS, commit 33c07768+dirty) |
| TEST-010 | contracts/mocks/DelegateWriter.sol<br>src/decoder/decode.ts<br>src/security/txPolicy.ts | tests/cus002/b-batch-admin.test.ts<br>tests/audit/p3-decoder-hardware-evidence.test.ts | automatizada, anvil local (demostración de riesgo) | PASS | NOT TESTED | Sí (HW-08) | TEST-010.json (sha256 42865f2e1565…, PASS, commit 33c07768+dirty) |
| TEST-011 | src/decoder/decode.ts<br>src/security/txPolicy.ts<br>contracts/TestToken.sol | tests/cus002/b-batch-admin.test.ts<br>tests/audit/p3-decoder-hardware-evidence.test.ts | automatizada, anvil local | PASS | NOT TESTED | Sí (HW-09) | TEST-011.json (sha256 4103f3ac14d7…, PASS, commit 33c07768+dirty) |
| TEST-012 | contracts/mocks/MockModule.sol<br>contracts/mocks/MockGuard.sol<br>src/decoder/decode.ts | tests/cus002/c-modules-manipulation.test.ts | automatizada, anvil local | PASS | NOT TESTED | Sí (HW-10) | TEST-012.json (sha256 3d8dbfac7393…, PASS, commit 33c07768+dirty) |
| TEST-013 | src/security/txPolicy.ts<br>src/decoder/decode.ts | tests/cus002/c-modules-manipulation.test.ts<br>tests/audit/p3-decoder-hardware-evidence.test.ts | automatizada, unitaria/política (prototipo de laboratorio) | PASS | N/A | No determinado (sin comprobación HW asignada; confirmar con Documento 11) | TEST-013.json (sha256 a37f36951748…, PASS, commit 33c07768+dirty) |
| TEST-014 | src/security/consistency.ts<br>src/eip712/safeTx.ts | tests/cus002/c-modules-manipulation.test.ts | automatizada, anvil local | PASS | NOT TESTED | Sí (HW-11) | TEST-014.json (sha256 9fde32e9f745…, PASS, commit 33c07768+dirty) |
| TEST-015 | src/security/networkGuard.ts | tests/cus002/d-resilience.test.ts<br>tests/security/rpc-swap.test.ts | parcial: solo subconjunto RPC (015a) automatizado | NOT TESTED | NOT TESTED | Sí (HW-12) | TEST-015.json (sha256 75d163f8762c…, NOT TESTED, commit 33c07768+dirty)<br>TEST-015a.json (sha256 5cc71827e548…, PASS, commit 33c07768+dirty) |
| TEST-016 | — | — | no definido (texto del Documento 11 no proporcionado) | NOT TESTED (sin implementación) | NOT TESTED | No determinable | ninguna |
| TEST-017 | src/safe/labSafe.ts | tests/cus002/d-resilience.test.ts | automatizada, anvil local | PASS | NOT TESTED | Sí (HW-13) | TEST-017.json (sha256 ba0828753919…, PASS, commit 33c07768+dirty) |
| TEST-018 | src/safe/labSafe.ts | tests/cus002/d-resilience.test.ts | parcial: solo distinción de direcciones/claves (018a); independencia organizativa requiere Seguridad/Custodia | NOT TESTED | NOT TESTED | Sí (HW-14) | TEST-018.json (sha256 ed5937d1f366…, NOT TESTED, commit 33c07768+dirty)<br>TEST-018a.json (sha256 a44c6951f7d7…, PASS, commit 33c07768+dirty) |

## Lectura
- **PASS (automatizado)** = las aserciones se ejecutaron y se cumplieron en anvil local con wallets de software. No equivale a TEST completo del Documento 11.
- **Hardware NOT TESTED** = ningún dispositivo físico conectado (Keystone 3 Pro, Ledger Flex, Trezor Safe 5/7).
- **TEST-001, TEST-002 y TEST-016**: el texto del Documento 11 no se proporcionó; no hay implementación ni evidencia. No se inventan.
- **TEST-015 y TEST-018** figuran NOT TESTED porque solo un subconjunto (015a RPC, 018a direcciones) está automatizado.
