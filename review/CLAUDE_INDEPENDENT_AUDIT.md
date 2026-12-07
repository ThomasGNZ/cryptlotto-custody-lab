# Auditoría independiente de `7ce926f`

Fecha: 2026-12-02 · Revisión de Git, secret scanner, evidencia y documentación. Solo inspección local no destructiva.

## 1. Resumen ejecutivo

**Veredicto: NOT APPROVED** para tratar el escaneo como prueba reproducible de ausencia de secretos sin corregir o acotar el auto-triage y la trazabilidad.

El commit `7ce926f433225bf80d1d1d71e34aee8bc87dffcd` añade triage individual a 135 valores hexadecimales, cambia el código de salida para aceptar candidatos reconocidos y registra el resultado ligado a `e26b832d39a221f376766ad7911e357f04982e72`. Los 8 hashes Safe enumerados en el plan coinciden con los 8 `codeHash` del fixture local, pero el clasificador no valida esos valores contra el fixture. Su regla para la ruta Markdown clasifica cualquier candidato en una fila de tabla como hash Safe.

La atribución `commits` se calcula a nivel de blob completo: reúne commits donde el blob apareció como lado anterior o posterior de un diff raw. No identifica de forma inequívoca cuándo se introdujo el candidato concreto ni qué ruta le corresponde si el blob idéntico aparece en más de un archivo. La evidencia sirve como inventario local con razones; no como procedencia por valor exhaustiva.

No ejecuté tests, escáner, herramientas de análisis ni operaciones de red blockchain. Slither, Mythril y Anvil permanecen **BLOCKED** según evidencia/documentación previa; esta revisión no cambia sus estados.

## 2. Revisión de la regla Safe codehash

### Implementación

En `scripts/scan-history.ts:111-142`, cada valor hex de 64 caracteres se intenta convertir en `Wallet` (`:113-114`). Si es un escalar secp256k1 válido y no una clave de desarrollo conocida (`:115-119`), se crea un candidato y se clasifica con ruta y texto de la línea (`:120-142`).

La regla cuestionada está en `scripts/scan-history.ts:133-134`:

```ts
path === "docs/AMOY_EXECUTION_PLAN.md" && /^\s*\|.*\|.*\|/.test(context)
```

Esta condición solo comprueba la ruta exacta y que la línea tenga forma general de fila Markdown. No exige que la celda diga `codeHash`, que la fila corresponda a uno de los ocho contratos permitidos, que la dirección de la misma fila sea la canónica, ni que el valor coincida con `fixtures/safe-v1.4.1-amoy.json` o con una fuente de despliegues aprobada. La justificación fija después “canonical Safe deployment” sin derivar esa propiedad de las condiciones.

### Posible impacto y contraste local

- Un hash arbitrario de una fila agregada a esa tabla podría marcarse `PUBLIC_SAFE_CODEHASH` / `VERIFIED`, aunque no sea el hash de bytecode Safe. Sí puede clasificar incorrectamente valores futuros.
- Hay falsos positivos semánticos: digest de transacción, digest de firma, identificador o dato de una fila no relacionada puede ser escalar secp256k1 válido y caer en esa regla.
- Un falso negativo también es posible: el mismo codehash escrito con formato distinto, fuera de una fila Markdown, en otra ruta o en una tabla con otra forma queda `REVIEW_REQUIRED`, aunque sea realmente público.
- **VERIFIED en esta revisión, solo para los datos actuales:** el plan contiene ocho cadenas hexadecimales de 64 caracteres y las ocho están presentes en los ocho `codeHash` del fixture local `fixtures/safe-v1.4.1-amoy.json`. Esta coincidencia local no corrige ni demuestra la solidez del criterio automático. No consulté red, paquete instalado ni registro externo.

### Validación robusta recomendada

Parsear la fila como tabla estructurada y exigir nombre de contrato + dirección + campo codeHash; vincular la dirección con una allowlist versionada para chain ID y versión de Safe; comparar el hash con el fixture firmado/versionado y con el artefacto de despliegue esperado. La excepción debe ser por valor exacto, no solo por ruta/contexto. Si falta una condición, usar `REVIEW_REQUIRED`. Registrar la regla/versión que justificó cada excepción y probar mutaciones: hash aleatorio en la misma celda, columna equivocada, dirección no aprobada, cadena truncada, codehash válido fuera de tabla.

## 3. Trazabilidad histórica de candidatos

### Construcción actual

1. `scripts/scan-history.ts:25-30` enumera objetos Git y asigna nombres a blobs a partir de `git rev-list --objects --all`; el mapa `reach` conserva un solo path por SHA de blob.
2. `scripts/scan-history.ts:31-45` procesa `git log --all --no-abbrev --raw --format=C %h`. Por cada fila raw añade el commit actual al set de **ambos** SHA, anterior y nuevo (`:39-44`).
3. Al crear un candidato (`:142`), guarda `path`, `line` y el conjunto `commitsOf.get(sha)` del blob completo, no una referencia a cada aparición del valor.

### Qué representa y qué no

- Representa los commits alcanzables desde las refs locales enumeradas por `git log --all` en que el blob exacto participó como SHA viejo o nuevo en una modificación raw. Para un blob creado y luego eliminado, ese set puede incluir tanto el commit que lo introduce como el que lo elimina; no etiqueta cuál acción ocurrió en cada commit.
- No vincula cada commit con `ADD`, `MODIFY`, `DELETE`, ruta, línea o rango de bytes del candidato. La asociación se hace por contenido de blob entero.
- Si un blob idéntico se usa en más de una ruta, `reach` guarda un solo nombre y puede atribuir la aparición a la ruta equivocada. La relación blob→commits también combina usos del mismo contenido en archivos distintos.
- Candidatos iguales que aparezcan varias veces en el mismo blob se deduplican mediante `new Set` en `:111`; el inventario es de candidatos únicos por blob, no de todas las apariciones textuales.
- `git log --all` no recorre commits inalcanzables aunque `cat-file --batch-all-objects` sí enumera blobs inalcanzables. Para estos blobs, commits no son recuperables con el mapa actual. “17 unreachable blobs” no equivale a 17 commits no alcanzables inspeccionados.
- Los 8 commits del JSON son commits alcanzables desde las refs locales en el momento de generar aquella evidencia. `remote_tracking_refs_available` lista `refs/remotes/origin/master`; `remote_refs` está vacío y `remote_live_check` es `BLOCKED`. No es evidencia de la historia viva de GitHub.

### Evidencia necesaria para procedencia completa

Guardar un registro por aparición con OID de blob, path, línea/offset, huella redactada, commit completo, parent, estado del diff (`ADD`/`MODIFY`/`DELETE`/`RENAME`), path anterior/nuevo y referencias que alcanzan el commit. Recorrer cada commit/tree de las refs declaradas y comparar parent→commit; para merges, declarar y procesar cada parent. Separar `first_seen_in_ref`, `introduced_by_commit`, `removed_by_commit` y `present_in_commit`. Para objetos no alcanzables, asociar blobs a árboles/commits solo cuando existan y reportar blobs sin contexto como `UNREACHABLE_NO_PROVENANCE`. No llamar a una relación de blobs una lista de commits introductores.

## 4. Hallazgos clasificados por severidad

### Alto

**A-01 — auto-triage puede ocultar una clave/candidato arbitrario (High).** `scripts/scan-history.ts:133-134` asigna `PUBLIC_SAFE_CODEHASH` a cualquier escalar válido encontrado en una fila Markdown de `docs/AMOY_EXECUTION_PLAN.md`; no verifica el campo, el contrato, la dirección o el valor. La clasificación se convierte en estado `VERIFIED` (`:142`), deja de aparecer entre `unresolvedHexCandidates` (`:220`) y permite que el veredicto sea “no secret…” (`:247`). Un nuevo valor sensible en esa fila puede bajar el código de salida y falsear la conclusión. Los ocho valores presentes coinciden con fixture local, pero la condición no exige esa coincidencia.

### Medio

**M-01 — procedencia por blob no identifica introducción del candidato (Medium).** `scripts/scan-history.ts:35-45, 142` mezcla commits old/new del blob, sin evento por valor ni por ruta. Dificulta respuesta forense de cuándo apareció o desapareció un candidato y puede mostrar commits de otro uso del mismo blob.

**M-02 — exposición del conjunto de commits limitada a refs locales (Medium).** `git log --all` no incluye commits inalcanzables; la enumeración de todos los objetos sí puede encontrar blobs huérfanos, pero no sus commits introductores. La consulta remota está bloqueada. No puede afirmarse cobertura del historial remoto o de commits unreachable no representados por refs.

### Bajo / Informativo

**L-01 — documentos de cierre desalineados (Low).** El JSON y `PHASE_3_6_AUDIT_REPORT.md` apuntan al escaneo de `e26b832`, mientras `SECRET_HISTORY_AUDIT.md` conserva el encabezado “Triage post-commit `645f6f9`” y el `HEAD` histórico `6f9df9a`. `EXECUTION_STATUS.md` incluye estado de 645, estado de e26 y dos filas para la consulta remota bloqueada. El contenido distingue bloqueos, pero necesita una sola cronología inequívoca.

**I-01 — veredicto y estado de escaneo.** El JSON conserva 135 `HEX_PRIVATE_KEY_CANDIDATE` en `totals_by_class`, pero informa cero `unresolved_hex_key_candidate_count` tras triage. Es correcto solo si todas las excepciones son seguras. Dado A-01, “no secret or valid-key candidate found” es más concluyente que lo que demuestra el proceso; se revisó el conjunto local, no un escaneo independiente de GitHub.

## 5. Revisión del diff y documentos

Diff completo: `review/DIFF_645f6f9_TO_7ce926f.patch`.

Cinco archivos modificados: `scripts/scan-history.ts`, `evidence/reports/secret-history-scan.json`, `docs/SECRET_HISTORY_AUDIT.md`, `docs/PHASE_3_6_AUDIT_REPORT.md`, `docs/EXECUTION_STATUS.md`. No hay contratos ni scripts de envío cambiados en este diff.

- El scanner añade el triage, captura estado de `git ls-remote` y separa refs tracking locales de refs remotas en vivo. No guarda stderr remoto; solo status/código y `error_code` de spawn, por lo que DNS se apoya en el log/contexto externo, no en el JSON por sí solo.
- El JSON coincide con el SHA `e26b832d39a221f376766ad7911e357f04982e72`; cobertura: 8 commits, 438 objetos, 318 blobs (todos textuales), 17 blobs unreachable, 199 rutas históricas, 20 borradas. 0 binarios y 0 >2 MiB omitidos. Lista una tracking ref local, `remote_live_check: BLOCKED`, `remote_refs: []`.
- El JSON y el informe Phase 3.6 coinciden en clases y conteos. `SECRET_HISTORY_AUDIT.md` conserva una sección con SHA previo. `EXECUTION_STATUS.md` contiene ambas eras y duplica el bloqueo de GitHub.
- No encontré una afirmación de que Slither/Mythril/Anvil se ejecutaran en este diff: están marcados `BLOCKED` y sus resultados históricos como `REPORTED` o timeout. Esto es consistente, aunque el `VERIFIED` en tests se refiere a intentar ejecutar Vitest y observar el error de Anvil, no a que los tests pasaran.

## 6. Estados de evidencia

- **VERIFIED:** HEAD local `7ce926f`; ref local `origin/master = e26b832`; `master` un commit por delante; diff cubre los cinco archivos listados; SHA e inventario del JSON; las ocho cadenas hex del plan aparecen en el conjunto de hashes del fixture local; no se invocó red blockchain.
- **REPORTED:** conteos/clasificaciones producidos por el escáner en el JSON (`85/14/1/32/1/2`, 0 unresolved, 0 confirmed); se inspeccionó el artefacto, no se volvió a ejecutar el scanner.
- **BLOCKED:** consulta GitHub en vivo (DNS/código 128 en la evidencia); Slither, Mythril y Anvil conforme a estado documentado.
- **NOT TESTED:** fuzzing del clasificador con entradas maliciosas, scanner contra refs remotas frescas, recorrido de commits inalcanzables, tests, despliegues, transacciones, Amoy y Mainnet.

## 7. Correcciones recomendadas

1. Cambiar la excepción documental de codehash por allowlist de tuplas exactas `(chainId, Safe version, contract name, address, codeHash)` validada contra fixture lockeado y hacer fallar a `REVIEW_REQUIRED` en cualquier discrepancia.
2. Añadir pruebas adversarias de mutación que inserten un valor hex arbitrario en la misma tabla, en otra columna y en un archivo con nombre equivalente; ninguno debe recibir una excepción Safe.
3. Rediseñar trazabilidad como eventos por path/commit/parent y ocurrencia. Registrar adición, cambio, eliminación, persistencia y renombre explícitamente; no heredar a cada candidato la unión genérica de commits del blob.
4. Separar conteos `candidate`, `triaged_non_secret` y `unresolved`; emitir conclusión sin “no secret” si quedan excepciones basadas solo en contexto o si las refs remotas no se consultaron.
5. Armonizar los tres documentos con una línea temporal: escaneo 645 histórico y escaneo actual e26, etiquetados claramente; quitar filas duplicadas sin borrar la historia.
6. Preservar `git ls-remote` stderr redactado/no secreto o un campo de error normalizado suficiente para distinguir DNS, credenciales y errores del servidor; mantener `BLOCKED` cuando no se consultó con éxito.

## 8. Veredicto

**NOT APPROVED** como evidencia suficiente para afirmar ausencia de secretos en el historial. El principal bloqueo es la excepción de codehash demasiado amplia: actualmente los valores conocidos coinciden con el fixture, pero el algoritmo no garantiza esa correspondencia y podría producir un falso negativo de seguridad al reconocer un candidato arbitrario como público. La trazabilidad por blob tampoco sustenta afirmaciones de commit introductor por candidato. No se alteraron archivos del proyecto, clasificaciones, commits ni entorno durante la auditoría.
