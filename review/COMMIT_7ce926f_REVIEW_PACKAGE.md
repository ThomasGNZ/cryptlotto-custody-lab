# Paquete de revisión técnica — `7ce926f`

Fecha: 2026-12-02 · Alcance: comparación local `645f6f9d025c7f9574b51582704d53fb8adac9fe..7ce926f433225bf80d1d1d71e34aee8bc87dffcd`.

## Estado Git verificado antes de crear este paquete

- **VERIFIED:** `HEAD` = `7ce926f433225bf80d1d1d71e34aee8bc87dffcd`.
- **VERIFIED:** `origin/master` local = `e26b832d39a221f376766ad7911e357f04982e72`; `git rev-list --left-right --count origin/master...master` dio `0 1`. `master` está exactamente un commit delante de la ref local.
- **VERIFIED:** antes de generar este paquete, el árbol estaba limpio (`## master...origin/master [ahead 1]`). Los dos archivos de `review/` creados por esta tarea quedan como archivos nuevos no rastreados; no se alteró el historial.
- **BLOCKED:** la consulta a GitHub no se ejecutó para esta revisión. La última evidencia guardada marca la consulta viva como `BLOCKED` (código 128), mientras la ref `refs/remotes/origin/master` es solo una referencia local.

## Artefactos

- Diff completo en formato Git patch, con rutas, modos, índices completos y contenido binario si lo hubiera: `review/DIFF_645f6f9_TO_7ce926f.patch` (82,765 bytes).
- Esta reseña técnica: `review/COMMIT_7ce926f_REVIEW_PACKAGE.md`.

El diff contiene **5 archivos modificados**, **0 añadidos** y **0 eliminados** dentro del intervalo:

| Archivo | Cambio técnico |
|---|---|
| `scripts/scan-history.ts` | Añade triage de cada candidato hexadecimal válido; incorpora SHA del HEAD, inclusión en refs locales, lista de refs locales de seguimiento y estado/código de la consulta `git ls-remote`. El código de salida pasa a depender de hallazgos reales o candidatos que sigan `REVIEW_REQUIRED`, en vez de rechazar todos los candidatos ya triados. |
| `evidence/reports/secret-history-scan.json` | Regenera el informe con `head = e26b832d39a221f376766ad7911e357f04982e72`, cobertura de 8 commits/438 objetos/318 blobs, estado remoto bloqueado y 135 filas individuales de triage. |
| `docs/EXECUTION_STATUS.md` | Añade el estado de triage y escaneo post-commit. Incluye dos filas sobre consulta remota bloqueada con contenido parcialmente redundante. |
| `docs/PHASE_3_6_AUDIT_REPORT.md` | Corrige el estado de publicación y documenta el resultado de triage, el HEAD analizado y el límite de consulta remota. |
| `docs/SECRET_HISTORY_AUDIT.md` | Añade el detalle de clasificación individual y el estado de refs locales frente a consulta en vivo. La sección añadida habla de triage post-commit `645f6f9`; el informe nuevo y el JSON ya apuntan a `e26b832`, por lo que ese encabezado/contenido quedó desfasado. |

## Cambios que afectan el resultado o el criterio de clasificación

1. **Regla de salida:** antes, todo `HEX_PRIVATE_KEY_CANDIDATE` forzaba revisión y código 1. Ahora los candidatos reconocidos por el triage cuentan como resueltos; solo `REAL_SECRET_SUSPECTED`, `REVIEW` o candidatos con estado `REVIEW_REQUIRED` conservan el fallo. Esto cambia el criterio de cierre del escáner.
2. **Triage estructural:** cada candidato conserva ruta, línea, commits asociados, clase, razón y estado. Las reglas automáticas usan ruta y contexto de línea. En particular, la regla de `docs/AMOY_EXECUTION_PLAN.md` acepta cualquier línea que parezca fila Markdown (`|...|...|`) como `PUBLIC_SAFE_CODEHASH`; no exige que la propia fila contenga el encabezado `codeHash` ni compara el valor con el fixture. Los 8 valores identificables como codeHash se repiten entre documentos/fixture, pero la regla general es más amplia que esa justificación y puede clasificar incorrectamente un futuro candidato insertado en otra fila de esa ruta.
3. **Atribución de commits:** `commits` se toma del mapa blob→commits que tocaron el blob entero. Por tanto puede listar commits que contenían el archivo/blob, sin demostrar que cada uno introdujera el candidato particular. La ruta y línea localizan el contenido, pero la atribución individual debe confirmarse con historial/blame si se necesita saber cuándo entró un valor concreto.
4. **Conteo de evidencia:** al ampliar el alcance al commit `e26b832`, aparecen 8 commits, 438 objetos totales y 318 blobs textuales; 20 rutas eliminadas y 17 blobs inalcanzables. Todos los 318 blobs textuales se leyeron: 0 binarios y 0 blobs mayores a 2 MiB omitidos.

## Verificación de evidencia post-commit

**VERIFIED:** el JSON declara el SHA completo `e26b832d39a221f376766ad7911e357f04982e72`; `head_commit_in_all_refs` es `true`. `git rev-list --all` incluye el HEAD local. El inventario mantiene los 135 candidatos con estas clases:

- 85 `HASH_EVIDENCE`.
- 14 `ANVIL_BROADCAST_HASH`.
- 1 `ANVIL_EVENT_TOPIC`.
- 32 `PUBLIC_SAFE_CODEHASH`.
- 1 `PUBLIC_LIBRARY_CONSTANT`.
- 2 `PUBLIC_TEST_DERIVATION`.

El JSON informa 0 `REVIEW_REQUIRED` y 0 hallazgos confirmados. Esto significa que el triage codificado no dejó candidatos abiertos; no implica que el escáner cubra GitHub, forks, clones o formatos no reconocidos.

Refs:

- **VERIFIED, local:** `remote_tracking_refs_available = ["refs/remotes/origin/master"]`; al momento de la inspección esa ref apuntaba a `e26b832`.
- **BLOCKED, remoto vivo:** el JSON tiene `remote_live_check.status = BLOCKED`, `exit_code = 128`, `remote_refs = []`. El documento registra fallo DNS. No se presenta como consulta exitosa a GitHub.

## Cambios documentales y discrepancias

- El encabezado de `PHASE_3_6_AUDIT_REPORT.md` afirma que la fase/triage fue publicada en `e26b832`; coincide con el SHA local de `origin/master` observado.
- `EXECUTION_STATUS.md` recoge el nuevo escaneo pero mantiene una fila de triage anterior con `645f6f9`; además, contiene dos filas equivalentes sobre la consulta remota bloqueada.
- `SECRET_HISTORY_AUDIT.md` añade resultados correctos en cantidad/clases, pero su encabezado `Triage post-commit 645f6f9` y la explicación asociada no corresponden al escaneo actualizado `e26b832`.
- En consecuencia, el JSON es la evidencia más precisa para el escaneo actual; los tres documentos todavía tienen referencias históricas que no están completamente armonizadas.

## Herramientas y alcance excluido

- **BLOCKED:** Slither, Mythril y Anvil permanecen bloqueados según el estado de Fase 3.6; este paquete no intenta ejecutarlos.
- **NOT TESTED:** no se ejecutaron pruebas, despliegues, transacciones, Amoy ni Mainnet. No se modificaron contratos ni código funcional de CryptLotto.
- No se hizo push ni se alteraron commits.
