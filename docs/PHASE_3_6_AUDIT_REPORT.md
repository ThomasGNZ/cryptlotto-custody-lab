# Fase 3.6 — remediación de auditoría y reproducibilidad

## Resumen ejecutivo

Se corrigieron los dos defectos de auditoría independientes: la clasificación automática de codehash Safe ya no confía en rutas o filas Markdown, y la relación candidato/commit ahora deriva de snapshots parent-linked de los árboles Git. Se añadieron pruebas aisladas, se fijó la dependencia de Safe usada por el clasificador y se regeneró el escaneo de historial.

**VERIFIED:** el último escaneo post-commit está en `evidence/reports/secret-history-scan.json`. Su `head` identifica el SHA completo de la revisión que se escaneó; la evidencia se guarda en un commit posterior para evitar una referencia autorreferencial. La tabla de clasificación registra 135 ocurrencias de candidatos, todas con clasificación sustentada, y 112 valores distintos con cronología. Cero candidatos quedaron sin clasificar y no se registraron secretos confirmados. El veredicto es `TRIAGE_COMPLETE`, no una garantía de ausencia absoluta de secretos.

## Hallazgos remediados

### Safe codehash — severidad previa: alta

**VERIFIED:** se eliminó la regla basada en la ruta `docs/AMOY_EXECUTION_PLAN.md` y en la forma genérica de una fila. El escáner ahora exige 64 dígitos hexadecimales, estructura etiquetada (`codeHash`, dirección y contrato), y una coincidencia exacta con cadena 80002, Safe 1.4.1, contrato, dirección y hash del registro canónico de `@safe-global/safe-deployments` y el fixture versionado. La dependencia del paquete queda fijada directamente en `package.json` y `package-lock.json` en la versión 1.37.67.

**VERIFIED:** los ocho registros del paquete y del fixture local coinciden. Se añadieron pruebas positivas JSON/Markdown y negativas para hashes arbitrarios, tablas genéricas, dirección incorrecta, versión incorrecta y formato inválido. La propagación a otras apariciones históricas se hace por igualdad del valor normalizado después de la validación exacta de una aparición; nunca por su ruta.

### Trazabilidad histórica — severidad previa: alta

**VERIFIED:** se quitó la asociación que presentaba los blobs viejo/nuevo de un diff como commits de introducción. El nuevo historial compara snapshots completos de árboles parent-linked y distingue primera aparición, reaparición, persistencia, blob modificado, adición o desaparición en una ruta y eliminación del árbol. Cada aparición conserva SHA completo del commit, ruta, blob completo y línea.

**VERIFIED:** las pruebas automatizadas cubren primera aparición, persistencia, cambio de blob, eliminación, migración de ruta, reaparición tras eliminación y ancestro no disponible. Si falta un padre relevante, el escáner deja `firstCommit` sin verificar en vez de inferirlo. Los blobs inalcanzables se escanean si están disponibles localmente; no se inventa una relación histórica cuando ningún árbol alcanzable los contiene.

## Severidad y riesgo residual

### Críticos

No se observó un secreto confirmado en la cobertura local reproducida (**VERIFIED** por el escáner y sus detectores). El resultado no equivale a una prueba matemática de que el repositorio no contenga secretos.

### Altos

Los dos defectos de metodología señalados en la auditoría independiente están corregidos y cubiertos por pruebas (**VERIFIED** en las pruebas locales indicadas abajo).

### Medios

- **BLOCKED:** no fue posible consultar las refs actuales de GitHub por fallo DNS. La referencia local `origin/master` no se presenta como verificación remota en vivo.
- **BLOCKED:** Slither, Mythril y Anvil no están disponibles en este entorno. Los 11 hallazgos Slither, dos hallazgos Low Mythril y timeouts previos son **REPORTED**, no se repitieron ni se elevaron a resultados verificados.
- **NOT TESTED:** hardware físico, transacciones, despliegues y preflight Amoy. No se usó Polygon Amoy ni otra red pública para esta remediación.

### Bajos / límites

- La detección sigue siendo heurística y no cubre formatos personalizados o secretos cifrados desconocidos.
- 17 objetos blob inalcanzables fueron identificados localmente; se escanean como contenido, pero sin árbol de commit no se atribuye una fecha histórica.
- Las pruebas EVM completas no se ejecutaron. La suite nueva no inicia una cadena ni despliega contratos.

## Validación ejecutada

| Comprobación | Estado | Resultado |
|---|---|---|
| `npm run test:history-audit` | **VERIFIED** | 10 pruebas, 10 aprobadas, 0 fallidas |
| `npm run typecheck` | **VERIFIED** | `tsc --noEmit`, exit code 0 |
| `git diff --check` | **VERIFIED** | Sin errores de whitespace en los cambios revisados |
| `npx tsx scripts/scan-history.ts` | **VERIFIED** | Exit code 0 tras triage completo; candidatos y cobertura detallados en JSON |
| Suite Vitest completa / Foundry | **NOT TESTED** | No se ejecutó para respetar la restricción de no desplegar ni realizar transacciones; Anvil/Foundry tampoco están disponibles en PATH |
| Slither / Mythril / Anvil | **BLOCKED** | Binarios no disponibles; no instalados durante esta tarea |
| Consulta GitHub en vivo | **BLOCKED** | DNS; el JSON marca `remote_live_check` como `BLOCKED` y `remote_refs` vacío |

## Estado de Git y alcance

La rama local es `master`; las correcciones se guardaron en commits locales descriptivos. `origin/master` es solo la referencia local conocida, porque DNS impidió comprobar el remoto. No se hizo push, no se reescribió historial y no se modificaron contratos ni el repositorio de CryptLotto producción. No se inicia otra fase ni se autoriza una fase posterior.

El diff completo de la remediación queda preparado como `review/REMEDIATION_DIFF.patch`; el informe de cierre está en `review/REMEDIATION_REPORT.md`.
