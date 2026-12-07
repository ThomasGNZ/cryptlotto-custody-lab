# Fase 3.5: estado de ejecución

Fecha: 2026-12-01 · Base publicada: `47a2b5b` · **La Fase 3.5 está commiteada en `6f9df9a`** (solo en local: **no empujada**, a la espera de tu autorización). Las verificaciones finales posteriores al commit están en la sección "Verificaciones finales" de `docs/PHASE_3_5_INDEPENDENT_AUDIT.md`. **Nada se ha desplegado ni enviado en Amoy; ninguna transacción (ni al fork); sin hardware físico.**

## Estado por objetivo
| # | Objetivo | Estado | Evidencia | Pendiente |
|---|---|---|---|---|
| 1 | Slither | **EJECUTADO PREVIAMENTE** (evidencia reportada); reejecución actual **BLOCKED** | `evidence/reports/slither-findings.json` | no está disponible en PATH/venv en esta sesión |
| 1 | Mythril | **EJECUTADO CON LÍMITES** | `evidence/reports/mythril-findings.json` | 3/5 completos; TestToken y TestBatch llegaron a 300 s. Los JSON parciales se conservan; no son PASS. Docker local sí estuvo disponible en la reejecución |
| 1 | Revisión manual de contratos | **PASS** | informe §1.3 | fuzzing/formal: NOT TESTED |
| 2 | Escaneo de historial Git local | **TRIAGE_COMPLETE local**: 0 secretos confirmados, 0 candidatos sin clasificar, 0 hallazgos REVIEW; GitHub remoto BLOCKED por DNS | `evidence/reports/secret-history-scan.json`, `SECRET_HISTORY_AUDIT.md` | el remoto vivo no pudo consultarse por DNS; revisar el estado actual cuando haya conectividad |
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
F35-01 `.gitignore` sin `keystore.json` (corregido) · F35-02 threshold 1 o 2 registrado como PASS en la recuperación (corregido) · F35-03 nonce sin verificar (corregido) · F35-04 Slither: 11 resultados, ninguno explotable · F35-05 Mythril: BLOCKED por la mañana, ejecutado después (2 Low aceptados) · F35-06 fork-preflight renombrado · F35-07 residuos locales podados.

## Cambios de código (solo correcciones; sin funcionalidades nuevas de producto)
`src/safe/ownerRecovery.ts`, `scripts/owners-recovery-check.ts` (threshold y nonce), `.gitignore`, `scripts/audit.ts` (sondas), nuevo `scripts/scan-history.ts`, `scripts/check-manual-tty.ts` y `src/evidence/manualTest.ts` (herramientas de auditoría/registro), tests `p9` y `p10`, ajuste del ayudante `full()` de `owners-recovery.test.ts`.

## Bloqueantes antes de Amoy
B-1 aprobación expresa [OP] · B-2 aprobar diseño y topes [OP] · B-3 prueba TTY manual [OP] · B-4 keystore, fondos y RPC [OP] · B-5 implementar validador/arnés/fork (tras aprobación) [BLOCKED]. (Mythril ya no es bloqueante.)

**No avanzo a la siguiente fase.** Espero tu revisión.

## Verificaciones finales posteriores a 6f9df9a (detalle en `PHASE_3_5_INDEPENDENT_AUDIT.md` §11)
| Verificación | Resultado |
|---|---|
| Documento de estado corregido (commit 6f9df9a) | **PASS** |
| Escaneo de todo el historial incl. 6f9df9a (5 commits, 297 blobs, 20 rutas eliminadas) | **PASS**: 0 hallazgos reales |
| Claves, mnemonics, passphrases, tokens, `.env`, keystores, archivos eliminados | **PASS** (todo público, desechable, sintético o hash) |
| El commit 6f9df9a no contiene archivos sensibles (32 archivos) | **PASS** |
| Slither | **EJECUTADO PREVIAMENTE**, 11 hallazgos en JSON; no reejecutado en esta sesión (no disponible) |
| Mythril | **EJECUTADO PREVIAMENTE** (Docker), 2 Low aceptados; límite de tiempo en 2 contratos; no reejecutado ahora (daemon no disponible) |
| Fuzzing, verificación formal | **No disponibles / pendientes** |
| Push | **No realizado** (espera tu autorización) |

## Verificación previa a push — actualización 2026-12-07

`6f9df9a` está confirmado en `master` y es ancestro del HEAD escaneado `214eefa`. La ejecución inicial cubrió 375 blobs y conservó dos coincidencias en REVIEW; su resultado fue luego reevaluado mediante la regla de digest exacto descrita abajo. La consulta remota quedó BLOCKED por DNS.

Los artefactos existentes confirman ejecuciones anteriores de Slither 0.11.6 (11 hallazgos) y Mythril v0.24.8 (5 contratos, 2 Low aceptados; 2 contratos con timeout). No se pudieron repetir ahora: Slither/Mythril no están disponibles localmente y Docker no tiene daemon activo. Fuzzing/formal siguen pendientes.

La inspección de nombres del commit `6f9df9a` no encontró archivos sensibles (32 archivos). El árbol de trabajo **no está limpio** y se preserva sin commit ni push; el listado se confirma con `git status --short --branch`.

### Actualización de herramientas — 2026-12-07

Slither 0.11.6 se ejecutó sobre el código local: 11 resultados, conjunto idéntico al inventario previo; JSON exitoso. Su código de proceso Windows fue `4294967295` (-1), queda como anomalía sin ocultar. Mythril v0.24.8 se reejecutó desde imagen local fijada, con red de contenedor desactivada y sin pulls: cinco contratos, dos findings Low; TestToken y TestBatch superaron el límite de 150 s. Ambos detalles y JSON están en `docs/PHASE_3_6_AUDIT_REPORT.md`.

### Escaneo de historial actualizado — 2026-12-07


### Reanálisis Mythril — 2026-12-07

La imagen local fijada se ejecutó con límite 300 s/contrato, `--pull=never` y `--network none`. 3 contratos terminaron; `TestToken` (315 s) y `TestBatch` (308 s) alcanzaron el límite. Se preservaron 2 findings Low y los 5 JSON válidos, pero solo 3 se registran como análisis completos. El código de salida observado fue 0 por defecto defectuoso previo (JSON válido equivalía a success); ahora el wrapper separa `json_valid` de `success` y marcaría esta ejecución incompleta con exit 1. Prueba del criterio: `npm run test:history-audit` 17/17 y typecheck PASS.

Validación EVM adicional tras el reanálisis: dos propiedades fuzz en Foundry, 256 runs cada una; `forge test -vv` **19/19 PASS**. Las propiedades confirman conservación de suministro y balance agregado en transferencia y batch atómico; solo se añadieron tests.
