# Fase 3.6 — remediación de auditoría y reproducibilidad

## Resumen ejecutivo

Se corrigieron los dos defectos de auditoría independientes: la clasificación automática de codehash Safe ya no confía en rutas o filas Markdown, y la relación candidato/commit ahora deriva de snapshots parent-linked de los árboles Git. Se añadieron pruebas aisladas, se fijó la dependencia de Safe usada por el clasificador y se regeneró el escaneo de historial.

**Ejecución anterior, reemplazada por la revalidación final:** el escáner había mantenido dos detecciones `credential-literal` en REVIEW. La última ejecución está documentada en “Revalidación final del escáner” y en el JSON actual; no se deben interpretar las métricas históricas de esta primera pasada como estado vigente.

## Hallazgos remediados

### Safe codehash — severidad previa: alta

**VERIFIED:** se eliminó la regla basada en la ruta `docs/AMOY_EXECUTION_PLAN.md` y en la forma genérica de una fila. El escáner ahora exige 64 dígitos hexadecimales, estructura etiquetada (`codeHash`, dirección y contrato), y una coincidencia exacta con cadena 80002, Safe 1.4.1, contrato, dirección y hash del registro canónico de `@safe-global/safe-deployments` y el fixture versionado. La dependencia del paquete queda fijada directamente en `package.json` y `package-lock.json` en la versión 1.37.67.

**VERIFIED:** los ocho registros del paquete y del fixture local coinciden. Se añadieron pruebas positivas JSON/Markdown y negativas para hashes arbitrarios, tablas genéricas, dirección incorrecta, versión incorrecta y formato inválido. La propagación a otras apariciones históricas se hace por igualdad del valor normalizado después de la validación exacta de una aparición; nunca por su ruta.

### Trazabilidad histórica — severidad previa: alta

**VERIFIED:** se quitó la asociación que presentaba los blobs viejo/nuevo de un diff como commits de introducción. El nuevo historial compara snapshots completos de árboles parent-linked y distingue primera aparición, reaparición, persistencia, blob modificado, adición o desaparición en una ruta y eliminación del árbol. Cada aparición conserva SHA completo del commit, ruta, blob completo y línea, además de los padres directos.

**VERIFIED:** las pruebas automatizadas cubren ramas independientes, rama sin el valor, merge que lo hereda de un padre, persistencia, cambio de blob, eliminación, migración de ruta, reaparición tras eliminación y padre no disponible. Las introducciones independientes se conservan en `firstCommits`; `firstCommit` solo se establece si la introducción es única y la ascendencia está completa. Si falta información relevante, no se inventa una introducción verificada. Los blobs inalcanzables se escanean si están disponibles localmente; no se inventa una relación histórica cuando ningún árbol alcanzable los contiene.

## Severidad y riesgo residual

### Críticos

No se observó un secreto confirmado en la cobertura local reproducida (**VERIFIED** por el escáner y sus detectores). El resultado no equivale a una prueba matemática de que el repositorio no contenga secretos.

### Altos

Los dos defectos de metodología señalados en la auditoría independiente están corregidos y cubiertos por pruebas (**VERIFIED** en las pruebas locales indicadas abajo).

### Medios

- **BLOCKED:** no fue posible consultar las refs actuales de GitHub por fallo DNS. La referencia local `origin/master` no se presenta como verificación remota en vivo.
- **VERIFIED con límites:** Slither y Mythril se ejecutaron en la revisión 2026-12-07; detalles, exit codes y timeouts están en el apartado de validación más reciente.
- **NOT TESTED:** hardware físico, transacciones, despliegues y preflight Amoy. No se usó Polygon Amoy ni otra red pública para esta remediación.

### Bajos / límites

- La detección sigue siendo heurística y no cubre formatos personalizados o secretos cifrados desconocidos.
- 19 objetos blob inalcanzables fueron identificados localmente; se escanean como contenido, pero sin árbol de commit no se atribuye una fecha histórica.
- Las pruebas EVM completas no se ejecutaron. La suite nueva no inicia una cadena ni despliega contratos.

## Validación ejecutada

| Comprobación | Estado | Resultado |
|---|---|---|
| `npm run test:history-audit` | **VERIFIED** | 14 pruebas, 14 aprobadas, 0 fallidas |
| `npm run typecheck` | **VERIFIED** | `tsc --noEmit`, exit code 0 |
| `git diff --check` | **VERIFIED** | Sin errores de whitespace en los cambios revisados |
| `npx tsx scripts/scan-history.ts` | **PASS local (`TRIAGE_COMPLETE`)** | Última ejecución: 0 secretos confirmados, 0 candidatos hex sin clasificar, 0 findings REVIEW; el chequeo remoto sigue BLOCKED por DNS. Métricas en JSON. |
| Suite Vitest completa / Foundry | **NOT TESTED** | No se ejecutó para respetar la restricción de no desplegar ni realizar transacciones; Anvil/Foundry tampoco están disponibles en PATH |
| Slither / Mythril | **EJECUTADO** | Slither 0.11.6: 11 findings, raw JSON válido, proceso exit -1 conservado. Mythril 0.24.8: 5 contratos, 2 Low, 2 timeouts |
| Consulta GitHub en vivo | **BLOCKED** | DNS; el JSON marca `remote_live_check` como `BLOCKED` y `remote_refs` vacío |

## Estado de Git y alcance

La rama local es `master`; las correcciones se guardaron en commits locales descriptivos. `origin/master` es solo la referencia local conocida, porque DNS impidió comprobar el remoto. No se hizo push, no se reescribió historial y no se modificaron contratos ni el repositorio de CryptLotto producción. No se inicia otra fase ni se autoriza una fase posterior.

El diff completo de la remediación queda preparado como `review/REMEDIATION_DIFF.patch`; el informe de cierre está en `review/REMEDIATION_REPORT.md`.


## Seguimiento de auditoría DAG — 2026-12-07

La revisión crítica encontró que la completitud se inicializaba desde el grafo entero; un padre ausente en un commit ajeno al valor podía contaminar `ancestryComplete` y ocultar un `firstCommit` que sí estaba probado para ese valor. Se cambió a completitud por valor y por ascendencia relevante. La prueba de regresión `an unrelated missing parent does not make this value's ancestry incomplete` pasa; la prueba de padre ausente relevante sigue exigiendo `FIRST_APPEARANCE_UNVERIFIED` y `firstCommit: null`.

**Ejecución anterior verificada:** `npm run test:history-audit` 14/14 y escaneo de 375 blobs que dejó dos coincidencias en REVIEW. La última ejecución posterior se registra en la sección final; no se hizo push.

## Validación EVM y suite integral — 2026-12-07

- `npm test`: 236/236 aprobadas en 28 suites; `vitest.config.ts` excluye el archivo Node Test Runner que se prueba aparte.
- `npm run test:history-audit`: 16/16 aprobadas en la ejecución más reciente. La completitud de ascendencia es específica a cada valor; los tests nuevos cubren triage por digest exacto y hashes estructurados de herramientas.
- `npm run typecheck`: exit 0.
- Foundry 1.10.1: `forge build` exit 0; `forge test` 17/17. Build reportó lints explícitos en mocks y `TestBatch`; se conservan como asuntos de laboratorio por diseño y no se ocultan. Al final hubo warning no fatal al escribir signature cache bajo el perfil del usuario.
- Todos los tests de integración usan Anvil local. Pruebas Safe/EIP-712 pasan en esa cadena local; no se envió ninguna transacción pública.
- EVM fuera de Anvil local: **NOT TESTED**. Protección Reserve 3/3: **NOT IMPLEMENTED / BLOCKED** por falta de especificación de roles y límites en el repositorio.

## Análisis estático y estado integrado — 2026-12-07

- **Slither 0.11.6:** 28 contratos / 102 detectores / 11 resultados (1 Medium, 7 Low, 1 Informational, 2 Optimization). El conjunto coincide exactamente por detector con `slither-findings.json`. `slither-raw.json` marca `success: true`; el proceso reportó código `-1` (Windows unsigned `4294967295`) sin señal ni error fatal. El código anómalo se conserva; no se normaliza a 0.
- **Mythril 0.24.8 — ejecución previa:** imagen local fijada y offline; 5/5 JSON, 2 Low. TestToken/TestBatch agotaron 150 s. La repetición a 300 s y el defecto del wrapper se documentan al final.
- **Pruebas integradas (ejecución previa):** Vitest 236/236 en 28 suites con Anvil local; Node history audit 14/14 en esa pasada; Foundry build exit 0 y 17/17 tests; typecheck exit 0; auditoría estática `scripts/audit.ts`: 0 Critical / 0 Warning. La revalidación posterior del historial alcanzó 16/16.
- **Limitaciones:** Mythril es bytecode-only; el análisis no modela ejecución DELEGATECALL real contra un Safe ni estado de despliegue. Slither excluye scripts y tests según el filtro documentado. Ninguno reemplaza auditoría externa.

## Revalidación final del escáner — 2026-12-07

El reporte inicial de esta fase conserva el resultado previo `REVIEW_REQUIRED` como historial. Después se agregaron dos reglas estrechas y probadas: literal espejo solo por digest SHA-256 completo coincidente con fixture desechable y confinamiento de todas sus apariciones a tests/diff/unreachable; los IDs Slither y digest de imagen Mythril requieren campo JSON y semántica coincidente. Ningún valor de candidato se guarda en la salida.

`npm run test:history-audit`: **17/17 PASS** (última ejecución; en la fecha de regeneración del escáner eran 16); `npm run typecheck`: PASS. La última ejecución completa del escáner sobre el mismo HEAD cubrió 25 commits, 627 objetos, 399 blobs textuales, 9.122.394 bytes, 27 blobs inalcanzables, 20 rutas eliminadas y cero omisiones; reportó **0 secretos confirmados, 0 candidatos hex sin clasificar, 0 findings REVIEW**, exit 0 / `TRIAGE_COMPLETE`. GitHub remoto sigue BLOCKED por DNS; forks y el estado remoto actual no están cubiertos. La evidencia autoritativa es `evidence/reports/secret-history-scan.json`.

## Reanálisis Mythril con límite 300 s — 2026-12-07

Se repitió el conjunto completo offline, sobre el mismo bytecode local y la misma imagen pinneada. `MockModule`, `MockGuard` y `DelegateWriter` completaron en 34/19/8 s. `TestToken` (315 s) y `TestBatch` (308 s) excedieron el límite configurado de 300 s según tiempo total; el artefacto marca `ELAPSED_LIMIT` porque no conserva la salida cruda para probar que Mythril mismo emitió un mensaje de timeout. Cinco JSON válidos, 3/5 análisis completos, dos hallazgos Low (TestToken SWC-116; MockModule SWC-107), cero High/Medium. La ejecución observada devolvió exit 0 porque el wrapper anterior contaba JSON válido como éxito pese al límite excedido. Se corrigió para separar `json_valid` de `success`, marcar análisis excedidos como incompletos y devolver exit 1 cuando cualquier análisis queda incompleto. `npm run test:history-audit` 17/17 y typecheck PASS; la prueba cubre parseable JSON con timeout y salida 1 esperada. El artefacto registra el exit observado y el exit según semántica corregida. Los dos contratos permanecen no exhaustivos.

La última suite Vitest completa también se reejecutó: `npm test` exit 0, **28 archivos / 236 pruebas PASS**, 488,82 s, Anvil local por loopback. No se volvió a generar el JSON detallado de `test:report` en esa ejecución.

Foundry se reejecutó después con dos fuzz properties nuevas: transferencia ERC-20 conserva `totalSupply`; batch atómico conserva suministro y suma de balances bajo montos válidos. `forge test -vv`: **19/19 PASS**, con 256 runs por propiedad (512 casos fuzz en total). No se modificaron los contratos.

## Revisión documental de hardware — 2026-12-07

Se contrastó `docs/HARDWARE_COMPATIBILITY.md` y los comentarios de `src/hardware/adapters.ts` con documentación oficial de Ledger, Keystone y Trezor. Ledger está migrando su antigua API `hw-app-eth` a Device Management Kit; la integración futura debe planificarse con el signer actual y Clear Signing de EIP-712 depende de metadatos de dominio, por lo que no se presume legibilidad en pantalla. Keystone documenta EIP-712 JSON como bytes dentro de UR `eth-sign-request` y QR animado; la referencia de firmware M-5.0+ no confirma ningún firmware/modelo concreto de Keystone 3 Pro. Trezor Connect v10 documenta `ethereumSignTypedData` con el objeto EIP-712 completo; el modelo de respuesta local sigue sin compilarse contra una dependencia fijada. Referencias y gates están en `docs/HARDWARE_COMPATIBILITY.md`.

**Pruebas:** `npm run typecheck` PASS; `npx vitest run tests/hardware` PASS (3 archivos, 19 tests) al exponer Foundry/Anvil local en `PATH` y ejecutar contra loopback. Una invocación inicial sin esa ruta no inició pruebas y salió con error de setup; no se cuenta como prueba. La suite no valida dispositivos: matriz física sigue 56/56 **NOT TESTED**.

## Ciclo autónomo posterior — 2026-12-07

### Mythril: ejecución vigente

**VERIFIED:** al reintentar con el daemon Docker local autorizado, el análisis completo del conjunto terminó con Mythril 0.24.8, imagen fijada `sha256:49e11758e359d0b410f648df5bbcba28a52e091a78e4772b5c02b9043666b4ff`, `--network none`, sin pull, sobre bytecode runtime local. Para abordar la explosión de búsqueda, esta ejecución usó timeout 600 s y `--max-depth 12` (la previa usó profundidad 24). Resultado: **5/5 procesos completos**, 0 timeouts, exit 0; TestToken 89 s, TestBatch 42 s, MockModule 19 s, MockGuard 13 s y DelegateWriter 9 s. Se encontró un Low en TestToken (SWC-116). La evidencia vigente está en `evidence/reports/mythril-findings.json` e incluye profundidad y comando.

**Límite:** “completo” significa que Mythril terminó dentro de la profundidad 12 solicitada; no es exhaustivo ni directamente comparable con la búsqueda más profunda. El resultado anterior a profundidad 24 con límite 300 s quedó en el historial Git: 3/5 concluidos, con dos Low (TestToken SWC-116 y MockModule SWC-107); TestToken y TestBatch superaron el límite. El Low SWC-107 previo no se descarta por no reaparecer en la búsqueda acotada. Debe mantenerse como finding histórico que requiere resolución/revisión, no interpretarse su ausencia actual como remediación.

**VERIFIED:** `node --import tsx --test tests/audit/history-provenance.test.ts` 17/17 PASS y `npm run typecheck` exit 0 después de agregar validación para `MYTHRIL_MAX_DEPTH` (4–128). No se modificó el bytecode ni se redujo una regla de severidad.

### Slither: findings y salida Windows

**REPORTED / REVIEW_REQUIRED:** el artefacto de ejecución del 7 de diciembre enumera 11 resultados; el detalle por hallazgo está en `evidence/reports/slither-findings.json`: SL-01 falso positivo justificado (asignación en ambas ramas); SL-02 zero-check ausente en mock; SL-03..06 llamadas externas dentro de loops (riesgo real de agotamiento de gas del caller; duplicados por wrappers públicos que comparten helpers); SL-07..08 orden de eventos ante reentrada (riesgo bajo y token fijado inmutable); SL-09 assembly intencional que demuestra corrupción de singleton con DELEGATECALL; SL-10..11 optimizaciones del mock. No se suprimieron. Revisión manual no identifica un hallazgo Medium explotable, pero los lows de loops y orden de eventos son reales bajo el alcance descrito.

El exit crudo `4294967295` equivale a -1 en la interfaz Windows. El stdout/stderr conservado dice que `evidence/reports/slither-raw.json` ya existía y que no se sobrescribió; por tanto el JSON raw de 11 resultados tiene timestamp anterior al wrapper y **no prueba una ejecución nueva exitosa de Slither en ese momento**. La causa inmediata observada es colisión de ruta de salida; no se atribuye al runtime de Windows sin más evidencia. El `slither` no está disponible en PATH en esta sesión, así que no se pudo repetir ni comprobar una salida con nombre único. Se conserva el exit anómalo y no se normaliza a PASS.

### TTY y Reserve

**NOT TESTED / HUMAN ACTION REQUIRED:** este canal no ofrece ventana de terminal Windows interactiva real. `docs/WINDOWS_TTY_MANUAL_TEST.md` contiene los diez pasos y `evidence/manual/windows-tty-manual-test.json` sigue vacío; no se usaron mocks como sustituto. La ejecución debe hacerla el operador en Windows Terminal/conhost con passphrase desechable.

**BLOCKED / NOT IMPLEMENTED:** se añadió `docs/PROTECTION_RESERVE_DECISIONS.md` con las decisiones faltantes de roles, límites, flujo Treasury/Reserve, recuperación, rotación, emergencia, Guard/módulos y aprobadores. No se inventaron owners ni parámetros.
