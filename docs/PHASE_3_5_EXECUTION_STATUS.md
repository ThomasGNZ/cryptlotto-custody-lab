# Fase 3.5: estado de ejecución

Fecha: 2026-12-01 · Base publicada: `47a2b5b` · Esta fase aún no está commiteada ni empujada (a la espera de tu revisión). **Nada se ha desplegado ni enviado en Amoy; ninguna transacción (ni al fork); sin hardware físico.**

## Estado por objetivo
| # | Objetivo | Estado | Evidencia | Pendiente |
|---|---|---|---|---|
| 1 | Slither | **PASS** (ejecutado) | `evidence/reports/slither-findings.json` | — |
| 1 | Mythril | **BLOCKED** | `PHASE_3_5_INDEPENDENT_AUDIT.md` §1.2 | Docker/WSL o Rust |
| 1 | Revisión manual de contratos | **PASS** | informe §1.3 | fuzzing/formal: NOT TESTED |
| 2 | Escaneo de todo el historial | **PASS** (0 reales) | `secret-history-scan.json`, `SECRET_HISTORY_AUDIT.md` | secret scanning de GitHub: NOT TESTED [OP] |
| 2 | `.gitignore` y archivos publicados | **PASS** tras corregir F35-01 | sondas en `scan-history.ts` y `audit.ts` | — |
| 3 | Windows TTY (crear keystore, passphrase oculta, doble entrada, recuperar 5 owners, reiniciar, recuperar) | **NOT TESTED** | `WINDOWS_TTY_MANUAL_TEST.md`, `evidence/manual/windows-tty-manual-test.json` (0/10 pasos) | **[OP]** ejecutar y registrar |
| 4 | Recuperación del Safe (10 combinaciones, owners, threshold, nonce, fugas) | **PASS** tras corregir F35-02/03 | `p9` (7 tests), `owners-recovery.test.ts` (17), `phase-3-5-recovery-probes-before-fix.txt` | — |
| 5 | Diseño del arnés de Amoy | **PASS** (diseño) | `AMOY_HARNESS_DESIGN.md` | implementación: **NOT TESTED / BLOCKED** hasta tu aprobación |
| 6 | Procedimiento de ensayo con fork | **PASS** (diseño y viabilidad de solo lectura) | diseño §12; `amoy-fork-rehearsal-preflight-…json` | ensayo completo: **NOT TESTED** |
| 7 | Informes | **PASS** | los 4 pedidos + guía TTY | — |

## Pruebas (log: `evidence/reports/phase-3-5-command-log.txt`)
| Suite | Resultado |
|---|---|
| `forge build` / `forge test` | OK / **17/17** |
| `npm run typecheck` | OK |
| `npm run test:report` | **236 PASS / 0 FAIL** en 28 archivos (+12 respecto a la Fase 3) |
| `npm run test:security` | 72/72 |
| `scripts/audit.ts` | 0 CRITICAL, 0 WARNING, 20 INFO |
| `scripts/scan-history.ts` | 0 hallazgos reales |
| `npm run manual:tty:check` | NOT TESTED (código 2) |
| Evidencias CUS-002 | 17 registros: 15 PASS, 2 NOT TESTED; hardware 56/56 NOT TESTED |

## Hallazgos de la fase
F35-01 `.gitignore` sin `keystore.json` (corregido) · F35-02 threshold 1 o 2 registrado como PASS en la recuperación (corregido) · F35-03 nonce sin verificar (corregido) · F35-04 Slither: 11 resultados, ninguno explotable · F35-05 Mythril BLOCKED · F35-06 fork-preflight renombrado · F35-07 residuos locales podados.

## Cambios de código (solo correcciones; sin funcionalidades nuevas de producto)
`src/safe/ownerRecovery.ts`, `scripts/owners-recovery-check.ts` (threshold y nonce), `.gitignore`, `scripts/audit.ts` (sondas), nuevo `scripts/scan-history.ts`, `scripts/check-manual-tty.ts` y `src/evidence/manualTest.ts` (herramientas de auditoría/registro), tests `p9` y `p10`, ajuste del ayudante `full()` de `owners-recovery.test.ts`.

## Bloqueantes antes de Amoy
B-1 aprobación expresa [OP] · B-2 aprobar diseño y topes [OP] · B-3 prueba TTY manual [OP] · B-4 keystore, fondos y RPC [OP] · B-5 implementar validador/arnés/fork (tras aprobación) [BLOCKED] · B-6 Mythril [BLOCKED].

**No avanzo a la siguiente fase.** Espero tu revisión.
