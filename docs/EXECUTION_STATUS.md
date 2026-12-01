# Execution Status

Updated 2026-12-01 (Phase 3.5 audit; see docs/PHASE_3_5_EXECUTION_STATUS.md). Counts below are the **current** ones; older per-phase counts are in git history and in each phase report. Everything runs on a local anvil with software lab keys. **Nothing has been deployed or sent on Polygon Amoy; no hardware device has been validated.**

## Current results (reproducible; see docs/PHASE_3_SECURITY_HARDENING_REPORT.md, section 8)
| Check | Result |
|---|---|
| forge build / forge test | OK / **17 passed** |
| npm run typecheck | OK |
| npm run test:report (all vitest) | **236 passed, 0 failed** in 28 files |
| npm run test:security | 72 passed |
| scripts/audit.ts (internal static audit, not external) | 0 critical, 0 warning, 20 info |
| Slither 0.11.6 | 11 results, none exploitable (1 Medium = justified false positive); Mythril v0.24.8 (Docker) run: 2 Low accepted, 0 High/Medium, time limit reached on 2 contracts |
| Full Git history secret scan | 0 real secrets (docs/SECRET_HISTORY_AUDIT.md) |
| Windows TTY manual test | NOT TESTED (operator must run it) |
| Evidence records (CUS-002) | 17: 15 PASS, 2 NOT TESTED (TEST-015 and TEST-018 in full); 0 claim hardware |
| Hardware matrix | 56 entries, **56 NOT TESTED** |
| Real Amoy preflight (read-only, 0 transactions) | 4 runs: NO-GO (provider 408) then GO, GO, GO 10/10 |

## Phases
| Phase | State |
|---|---|
| 1 Environment + network guard | Done. Chains 31337/80002 only; 137 blocked. Foundry 1.10.1 (sha256-verified), `~/.foundry/bin`. |
| 2 Contracts | Done (TestToken, TestBatch, mocks, chain-guarded deploy scripts). |
| 3 Safe 3/5 (local) | Done: Safe v1.4.1 canonical bytecode on local anvil. |
| 4 EIP-712 | Done: SafeTx and ERC-20 Permit, positive and negative cases. |
| 5 Automated CUS-002 tests | TEST-003..014, 015a, 017, 018a PASS (software wallets). TEST-015 and TEST-018 NOT TESTED in full. |
| 6 Hardware adapters | Interfaces and Ledger/Trezor/Keystone adapters (injected clients, fail closed, mandatory expectedAddress, device-to-owner binding). Plumbing tests with fakes only. |
| 7 Evidence | Recorder, summary, compliance matrix, traceability matrix generated from real results. |
| 8 Internal audit | Done twice (Phase 2 and Phase 3 re-audit). Not an external audit. |
| Phase 2 audit (2026-11-30) | 11 defects found and fixed (commit `e77432a`): docs/PHASE_2_AUDIT_REPORT.md. |
| Phase 3 hardening, first pass (2026-11-30) | Encrypted keystores, fail-closed env/deployer, Amoy read-only preflight (commit `edeab31`). |
| Phase 3 hardening, second pass (2026-12-01) | Run-time passphrase prompt, owner recovery across processes (all 10 three-of-five subsets), fee-history preflight check, device-owner binding, policy completion (this entrega): 12 more defects/gaps fixed (H-13..H-23). |

| Phase 3.5 audit (2026-12-01) | Slither, history scan, recovery re-audit (threshold/nonce defects fixed), Amoy harness design, fork rehearsal design, manual TTY guide. Committed locally as 6f9df9a (not pushed). |

## Not done / blocked
- Polygon Amoy execution: not started; needs your explicit approval, the operator actions (keygen, funding, ack) and an Amoy evidence harness (BLOCKED, not implemented).
- Fork rehearsal helper (fundLocal only supports 31337): BLOCKED.
- Terminal (TTY) prompt on real Windows: NOT TESTED (manual).
- Document 11: only TEST-003..015, 017, 018 are tracked; TEST-001, 002, 016 and 019+ need the document text.
- All physical-hardware checks (Keystone 3 Pro, Ledger Flex, Trezor Safe 5/7): NOT TESTED.
# Fase 3.6 — estado actual (2026-12-01)

Fase 3.6 y su triage fueron publicados en `e26b832d39a221f376766ad7911e357f04982e72`. El escaneo descrito abajo corresponde al HEAD completo anterior auditado, `e26b832`.

| Actividad | Estado | Resultado |
|---|---|---|
| `npm run typecheck` | **VERIFIED** | Pasa tras cambios de Fase 3.6. |
| Escáner de historial Git | **VERIFIED** | Reejecutado contra objetos locales; JSON separa secretos confirmados de candidatos hex sin resolver y declara el SHA exacto. Claves hex válidas requieren triage, con falsos positivos. GitHub no accesible: su historia no está cubierta. |
| Triage post-commit | **VERIFIED** | HEAD exacto `645f6f9d025c7f9574b51582704d53fb8adac9fe`; incluidos `refs/remotes/origin/master` local y confirmación de que HEAD pertenece a refs locales. 135 candidatos clasificados (85 hashes de evidencia, 14 hashes Anvil, 1 event topic, 32 Safe codeHash, 1 constante pública y 2 valores CREATE2); 0 `REVIEW_REQUIRED`, 0 secretos confirmados. |
| Escaneo final post-commit | **VERIFIED** | `evidence/reports/secret-history-scan.json` ligado al SHA completo `e26b832d39a221f376766ad7911e357f04982e72`; incluye el commit en refs locales, inventario de 135 candidatos y refs locales de seguimiento. |
| Consulta remota en vivo | **BLOCKED** | Ref local `refs/remotes/origin/master` registrada por separado. `git ls-remote` no resolvió GitHub; no se afirma haber verificado en vivo la ref remota. |
| Consulta remota GitHub | **BLOCKED** | `git ls-remote` falló por resolución DNS. No representa una consulta exitosa a la ref remota viva. |
| Slither 0.11.6 | **BLOCKED** | No instalado; wrapper `npm run audit:slither` devuelve 127 porque el spawn falla ENOENT (`process_exit_code: null`). Esto prueba el comportamiento del wrapper aquí, no explica el 127 histórico. Los 11 hallazgos previos son **REPORTED**, no reproducidos. |
| Pruebas Safe/EIP-712 en Anvil | **BLOCKED** | Vitest no inicia porque falta `anvil` en la ruta esperada. Suites y proceso de recuperación: **NOT TESTED** en esta fase. |
| Mythril con timeout ampliado | **BLOCKED** | Docker daemon inaccesible. Los análisis previos de TestToken y TestBatch terminaron por timeout y no son exhaustivos (**REPORTED**). |
| Amoy, mainnet, hardware | **NOT TESTED** | No se realizaron conexiones ni operaciones. La fase siguiente no está autorizada. |

Informe completo: `docs/PHASE_3_6_AUDIT_REPORT.md`.
