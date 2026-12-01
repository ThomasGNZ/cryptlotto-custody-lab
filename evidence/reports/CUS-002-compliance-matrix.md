# CUS-002 Compliance Matrix (Document 11) — CryptLotto Custody Lab

Generated: 2026-12-01T18:22:42.493Z

> Laboratory results on local anvil / software lab wallets. Not hardware validation, not production, not an approval of hardware, custody, governance, financing or legal authorisation.

| Test | Title | Automated (software) | Hardware | Needs HW | Needs manual | Needs Security | Complete |
|---|---|---|---|---|---|---|---|
| TEST-003 | Conexión con Safe | PASS | NOT TESTED | yes | no | no | NO |
| TEST-004 | Firma SafeTx EIP-712 | PASS | NOT TESTED | yes | no | no | NO |
| TEST-005 | Verificación de dominio | PASS | NOT TESTED | yes | yes | no | NO |
| TEST-006 | Transferencia ERC-20 | PASS | NOT TESTED | yes | yes | no | NO |
| TEST-007 | Alteración de destinatario y cantidad | PASS | NOT TESTED | yes | yes | no | NO |
| TEST-008 | Batch | PASS | NOT TESTED | yes | yes | no | NO |
| TEST-009 | Operaciones administrativas | PASS | NOT TESTED | yes | yes | no | NO |
| TEST-010 | CALL y DELEGATECALL | PASS | NOT TESTED | yes | yes | no | NO |
| TEST-011 | Allowances | PASS | NOT TESTED | yes | yes | no | NO |
| TEST-012 | Modules y Guards | PASS | NOT TESTED | yes | yes | no | NO |
| TEST-013 | Rechazo de transacciones manipuladas | PASS | N/A | no | no | no | NO |
| TEST-014 | Inconsistencia entre propuesta y datos de firma | PASS | NOT TESTED | yes | yes | no | NO |
| TEST-015 | Indisponibilidad de servicios | NOT TESTED | NOT TESTED | yes | yes | no | NO |
| TEST-017 | Pérdida de un propietario y funcionamiento del quórum | PASS | NOT TESTED | yes | yes | no | NO |
| TEST-018 | Independencia de propietarios | NOT TESTED | NOT TESTED | yes | yes | yes | NO |

## Notes
- **TEST-013**: No hardware check mapped for this test; confirm against Document 11 whether a device observation is required.
- **TEST-015**: Only the RPC subset is automated (TEST-015a). Full test needs Safe{Wallet}/Transaction Service/signing apps.
- **TEST-018**: Only address/key distinctness is automated (TEST-018a). Organisational independence needs Security/Custody.

## Not in this matrix
Document 11 text was not provided, so TEST-001, TEST-002, TEST-016, TEST-019+ (Document 11 text not provided) are not tracked here.
