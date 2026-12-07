# Execution Status — CryptoLotto Custody Lab

Actualizado para la remediación local de Fase 3.6. No autoriza ni inicia otra fase.

## Verificación vigente

| Área | Estado | Evidencia / alcance |
|---|---|---|
| Safe codehash | **VERIFIED** | Coincidencia local exacta de 8/8 registros entre `@safe-global/safe-deployments` v1.37.67 y fixture Safe 1.4.1; clasificador y pruebas negativas/positivas actualizados. |
| Historial de candidatos | **VERIFIED** | Clasificación por ascendencia, no por orden de iteración; `firstCommits` conserva introducciones independientes, eventos incluyen padres directos y `firstCommit` queda nulo si hay varias introducciones o falta historia. |
| Escáner de historial | **TRIAGE_COMPLETE (refs locales)** | HEAD `214eefa2b41428933518ca4f8c5747aa0b968312`; 0 secretos confirmados, 0 candidatos hex sin clasificar, 0 findings REVIEW; exit 0. Consulta remota bloqueada por DNS. |
| `npm run test:history-audit` | **VERIFIED** | 17/17 pruebas aprobadas, incluidos DAG, triage semántico y regresión de veredicto Mythril ante timeout. No requiere red, Anvil ni despliegues. |
| `npm run typecheck` | **VERIFIED** | `tsc --noEmit` finalizó con exit code 0. |
| `git diff --check` | **VERIFIED** | Sin errores de whitespace reportados. |
| Slither | **EJECUTADO**; 11 hallazgos y JSON válido | Análisis 0.11.6 reproducido; `slither-raw.json` indica `success: true`, mismo conjunto de 11 que el registro previo. El proceso sale como Windows `4294967295` (-1), conservado como anomalía de ejecución. |
| Mythril | **INCOMPLETO**; 3/5 análisis completos, 5/5 JSON válidos, 2 Low | Imagen v0.24.8 verificada por ID; `--pull=never`, `--network none`. TestToken (315 s) y TestBatch (308 s) excedieron el límite configurado 300 s según tiempo total; evidencia marca `timeout_basis: ELAPSED_LIMIT` (no se conserva mensaje interno de timeout). Wrapper los trata como incompletos y exit 1. |
| Anvil / pruebas Safe EVM | **VERIFIED local** | Anvil 1.10.1; Vitest 236/236 y Foundry 17/17. Solo localhost; ninguna transacción pública. |
| Hardware físico | **NOT TESTED** | Los mocks y clientes inyectados no prueban dispositivos físicos. |
| GitHub remoto en vivo | **BLOCKED** | `git ls-remote` falla por DNS. `refs/remotes/origin/master` es una ref local, no confirmación actual de GitHub. |
| Polygon Amoy / Mainnet | **NOT TESTED** | Ninguna conexión, operación, despliegue ni transacción fue realizada en redes públicas. |

## Evidencia del escáner

`evidence/reports/secret-history-scan.json` es la fuente de métricas. Su campo `head` contiene el SHA completo del commit escaneado. El JSON se guarda en un commit posterior al escaneo: así el objeto que contiene la evidencia no afirma incluir su propio hash. `coverage.remote_live_check` separa el chequeo remoto en vivo de `coverage.remote_tracking_refs_available` y `coverage.remote_refs`.

El escáner termina con código 1 cuando detecta hallazgos confirmados o candidatos escalares sin clasificar. La ejecución más reciente para HEAD `214eefa2b41428933518ca4f8c5747aa0b968312` terminó con código 0 y veredicto `TRIAGE_COMPLETE`; los resultados previos con dos hallazgos de texto en REVIEW quedan como historial reemplazado. Esto no garantiza exhaustividad frente a formatos no reconocidos ni consulta refs remotas vivas.

## Validaciones reproducidas

Foundry, Vitest, Slither y Mythril se ejecutaron de nuevo en esta revisión; sus alcances, límites y resultados actuales están en `docs/PHASE_3_6_AUDIT_REPORT.md`. Los 56 casos que requieren hardware siguen **NOT TESTED**; los mocks no constituyen validación física.

## Repositorio

Las correcciones se guardan localmente en `master`. La referencia `origin/master` disponible es local y la consulta en vivo quedó bloqueada por DNS. No se hizo push, no se reescribió historial, no se modificaron contratos de producción, y no se ha autorizado una siguiente fase.

## Revalidación local — 2026-12-07

- Trazabilidad DAG: `npm run test:history-audit` **16/16 PASS**; se añadió cobertura de padres ausentes no relacionados con un valor, digest exacto de fixtures y hashes estructurados de herramientas.
- TypeScript: `npm run typecheck` **PASS**.
- Vitest + Anvil loopback: `npm test` **236/236 PASS** en 28 suites. Sin RPC público.
- Foundry 1.10.1: `forge test` **19/19 PASS**, incluyendo dos fuzz properties de 256 runs cada una. Se vio un warning no fatal de acceso al caché local de firmas al finalizar; la recompilación correspondiente a los tests pasó.
- Historial (ejecución anterior): 25 commits locales, 375 blobs textuales; dos coincidencias `credential-literal` retenidas como `REVIEW`; esa clasificación fue reemplazada por la revalidación completa de 399 blobs al final de este informe.
- Slither 0.11.6: **11 hallazgos** (1 Medium, 7 Low, 1 Info, 2 Optimization), mismo conjunto que antes; JSON `success:true`, pero proceso exit `-1` representado como 4294967295.- Mythril 0.24.8: **5/5** contratos procesados; 2 Low aceptados; TestToken y TestBatch alcanzaron el timeout de 150 s.
- Protection Reserve 3/3: no está representado en contratos, tipos ni pruebas. No se inventa política/owners; falta especificación de límites, roles y relación con Treasury 3/5.

## Revalidación local autónoma — 2026-12-07

Para estado consolidado consultar `docs/FINAL_LAB_STATUS.md`; evidencia y alcance en `docs/PHASE_3_6_AUDIT_REPORT.md`.

- Mythril 0.24.8: nueva ejecución local, imagen pinneada, contenedor sin red, 5/5 contratos completos en profundidad 12, exit 0, un Low actual en TestToken (SWC-116). Profundidad 12 no es exhaustiva. El SWC-107 de MockModule de la pasada previa de profundidad 24 se mantiene como finding histórico abierto.
- Slither: 11 resultados existentes preservados, pero el intento documentado encontró que el JSON objetivo ya existía y no fue sobrescrito; el exit -1 / `4294967295` permanece. Sin binario disponible en PATH no hubo repetición limpia: estado REVIEW_REQUIRED, no PASS.
- TTY Windows: `npm run manual:tty:check` mostró 0/10 pasos y NOT TESTED; código de salida observado 1. Requiere ejecución del operador en terminal real.
- Reserve 3/3: decisiones requeridas enumeradas en `docs/PROTECTION_RESERVE_DECISIONS.md`; sigue BLOCKED/NOT IMPLEMENTED hasta aprobación.
- Node history audit: 17/17 PASS; typecheck exit 0. `git diff --check` exit 0 con avisos de conversión LF/CRLF. La consulta DNS a GitHub no resolvió y no se consultaron refs remotas.

No se usó Amoy/Mainnet, ni se desplegó o transmitió transacción. No se creó commit ni se hizo push.
- Sin despliegues, RPC público ni transacciones. No push; working tree con cambios locales sin commit.

## Revisión documental hardware — 2026-12-07

La guía y los comentarios de los adaptadores se contrastaron con documentación oficial actual de Ledger, Keystone y Trezor. Se corrigió la referencia obsoleta a la API Ledger heredada como flujo recomendado: la integración futura debe evaluar DMK, y el Clear Signing de EIP-712 puede depender de metadatos. Se precisó el flujo EIP-712 JSON/UR de Keystone y se documentó que el tipo de respuesta Trezor todavía no se comprueba contra una versión fijada instalada. `npm run typecheck` PASS; suite física no ejecutada. `npx vitest run tests/hardware` PASS (3 archivos/19 tests) en Anvil local con Foundry explícito en PATH; la primera invocación sin esa ruta falló durante el setup y no ejecutó casos. Los 56 checks físicos siguen NOT TESTED.

## Estado del escáner de historial — última ejecución 2026-12-07

La evidencia actual reemplaza el resultado anterior `REVIEW_REQUIRED`: el escáner completo terminó con código 0, 0 secretos confirmados, 0 candidatos hex sin clasificar y 0 hallazgos REVIEW (`TRIAGE_COMPLETE`). Cubrió 25 commits locales, 627 objetos, 399 blobs textuales, 9.122.394 bytes, 27 blobs inalcanzables y 20 rutas eliminadas. Los dos hallazgos de texto anteriores se reclasificaron únicamente tras probar digest SHA-256 exacto con fixture desechable y confinamiento de todas las apariciones a tests/diff/unreachable; IDs Slither e imagen Mythril se validaron estructuralmente. La conexión a GitHub sigue BLOCKED por DNS. Ver `evidence/reports/secret-history-scan.json` y `docs/SECRET_HISTORY_AUDIT.md`.

## Mythril — reanálisis con límite extendido

El intento offline con `MYTHRIL_EXECUTION_TIMEOUT_SECONDS=300` excedió el tiempo configurado según duración total en `TestToken` (315 s incluidos márgenes del proceso) y `TestBatch` (308 s); los otros tres contratos completaron. La evidencia etiqueta `ELAPSED_LIMIT`; no contiene un mensaje crudo de timeout de Mythril, por lo que se evita atribuirlo al motor más allá del límite de pared. Se obtuvieron JSON válidos para 5/5 y se mantuvieron 2 hallazgos Low. El proceso observado devolvió 0 bajo la implementación previa del wrapper, que confundía JSON parseable con análisis completo. El wrapper ahora registra `json_valid` por separado, marca los dos análisis incompletos, resume 3/5 completos y devuelve exit 1. Prueba regresiva: `npm run test:history-audit` 17/17; `npm run typecheck` PASS. `evidence/reports/mythril-findings.json` conserva ambos códigos (observado y bajo semántica corregida) sin atribuir completitud a los análisis que excedieron el límite.

## Vitest completo — reejecución 2026-12-07

`npm test` terminó con exit 0: **28 archivos y 236/236 pruebas aprobadas**, duración reportada 488,82 s. Usó Anvil local por loopback; sin RPC público. El JSON de `test:report` no se regeneró en esta ejecución, por lo que este resultado corresponde a la salida real del comando y no a una nueva evidencia por caso.
