# Auditoría de secretos e historial Git

## Resultado vigente

**VERIFIED:** `evidence/reports/secret-history-scan.json` es la evidencia generada por `scripts/scan-history.ts`. Su campo `head` contiene el SHA completo del árbol escaneado; el artefacto se publica en el commit siguiente porque un archivo no puede incluir de forma estable el hash del commit que contiene su propia versión. El commit escaneado, la cobertura y el resultado están registrados dentro del JSON.

**Ejecución anterior (2026-12-07, reemplazada por la revalidación al final de este documento):** el escaneo de 375 blobs encontraba dos coincidencias `credential-literal` en `REVIEW` y salía con código 1. Los detalles se conservan como historial del proceso; el estado actual está en “Revisión de triage con evidencia semántica”.

**VERIFIED:** el código hexadecimal se considera candidato cuando es un escalar secp256k1 válido, sin exigir que su dirección derivada aparezca en el historial. Los valores no se almacenan ni imprimen. La evidencia usa identificadores opacos abreviados, rutas, líneas, commits y blobs.

## Safe codehash

La clasificación `PUBLIC_SAFE_CODEHASH` ya no depende de la ruta del archivo ni de la presencia de cualquier fila Markdown. Requiere formato de 32 bytes, campo estructural `codeHash`, contrato y dirección asociados, y coincidencia exacta de cadena 80002, versión 1.4.1, contrato, dirección y codehash entre el paquete fijado `@safe-global/safe-deployments` y el fixture versionado. Los ocho registros del paquete coinciden con el fixture (**VERIFIED**, comprobación local). Los 32 resultados son ocurrencias triageadas; varias apariciones pueden representar el mismo valor.

Las pruebas negativas rechazan valores arbitrarios en una tabla con aspecto de Safe, tablas genéricas, direcciones o versiones incorrectas y formatos malformados. Las positivas cubren el esquema JSON y el encabezado español del plan. Las apariciones históricas del mismo valor solo heredan la clasificación después de que otra aparición haya validado ese valor contra el registro confiable; la ruta, por sí sola, nunca eleva la clasificación.

## Trazabilidad

`hex_candidate_history` deriva la cronología de snapshots de árboles completos de commits alcanzables desde las refs locales. Cada aparición incluye commit completo, ruta, blob completo y línea; los eventos y la lista `commitParents` registran también los padres directos. Distingue `FIRST_APPEARANCE`, `FIRST_APPEARANCE_UNVERIFIED`, `REAPPEARED_AFTER_REMOVAL`, `ADDED_AT_PATH`, `PERSISTED`, `MODIFIED_BLOB`, `DISAPPEARED_FROM_PATH` y `REMOVED_FROM_HISTORY`.

Las introducciones se determinan por la ascendencia de cada commit, no por el orden de iteración. `firstCommits` lista todas las primeras introducciones verificadas en ramas independientes y cada evento incluye sus padres directos. El campo de compatibilidad `firstCommit` solo contiene un SHA si existe exactamente una introducción y el grafo está completo; con varias introducciones o ascendencia incompleta queda `null`. `REAPPEARED_AFTER_REMOVAL` requiere un ancestro conocido con el valor y ningún padre directo que lo contenga. Cada valor expone `ancestryComplete`; los padres ausentes generan un evento no verificado y no elevan una primera aparición a conclusión verificada.

Un blob asociado a un commit no se interpreta como prueba de introducción. La primera aparición se determina comparando el valor con los árboles de todos los padres. Los objetos no alcanzables se escanean como blobs, pero no se les atribuye una fecha o commit cuando no existe una relación de árbol alcanzable que lo demuestre. Un inventario anterior registraba 17 blobs inalcanzables; la última ejecución registró 27. En ambas ejecuciones no se omitieron blobs binarios o mayores de 2 MiB.

## Cobertura y límites

**Ejecución anterior (reemplazada):** el SHA escaneado también era `214eefa2b41428933518ca4f8c5747aa0b968312` y cubría 590 objetos/375 blobs. Las métricas y veredicto actuales están en la sección final y el JSON reproducible.

**BLOCKED:** la consulta de solo lectura `git ls-remote` falló por DNS (código 128). `remote_refs` está vacío. `refs/remotes/origin/master` es una referencia local y no confirma el estado actual de GitHub ni el historial remoto más reciente.

**NOT TESTED:** forks, clones, cachés externos, archivos binarios u objetos mayores que el límite (en esta ejecución no hubo omisiones), hardware físico y formatos de secreto no reconocidos por los detectores.

La detección sigue siendo heurística: incluye PEM, keystore JSON, mnemónicos BIP-39 ingleses con checksum, escalares hexadecimales, patrones de tokens y credenciales, passphrases y nombres de archivos sensibles. No existe garantía de detectar formatos personalizados o secretos cifrados desconocidos.

## Estados de herramientas relacionadas

- **Slither — EJECUTADO 2026-12-07:** 0.11.6, 11 resultados y mismo conjunto que la evidencia previa; JSON `success:true`. El proceso tuvo exit code Windows `4294967295` (-1), no se silencia.
- **Mythril — EJECUTADO 2026-12-07:** v0.24.8, imagen local fijada, `--pull=never`, `--network none`; 5/5 informes parseados, 2 Low, timeout (150 s) en `TestToken` y `TestBatch`. No son resultados exhaustivos.
- **Anvil — EJECUTADO localmente:** 1.10.1; las suites Vitest usaron Anvil en loopback, chain 31337/80002 reportada en local; no se usó RPC público.
- **NOT TESTED — hardware físico:** las pruebas de adaptadores con mocks no constituyen evidencia de una firma con un dispositivo físico.

## Contingencia

Si una ejecución futura encuentra un secreto confirmado, detener cualquier publicación, no copiar el valor a informes o chats, tratarlo como comprometido, rotarlo en su origen y evaluar el alcance antes de cualquier limpieza del historial. No reescribir historial como sustituto de rotación.

## Verificación previa a push (2026-12-07)

- `6f9df9a` existe y es ancestro de HEAD. Su árbol contiene 32 archivos; la inspección de nombres no encontró `.env`, keystores, claves, seeds, mnemonics ni archivos de credenciales. El escaneo de contenido de todos los blobs locales no encontró secretos confirmados.
- El único nombre señalado por la regla de nombres sensibles es `src/security/secrets.ts`, un módulo de código fuente con funciones `registerSecret`, `containsSecret`, `assertNoSecrets`, `redactUrls` y `redactSecrets`; no es un archivo de credenciales ni pertenece a `6f9df9a`.
- El working tree **no está limpio**: existen cambios de auditoría en curso y artefactos de revisión sin seguimiento. No se hizo commit ni push.
- No autoriza ni realiza una publicación: la consulta a GitHub no pudo completarse por DNS.

## Revisión de triage con evidencia semántica — 2026-12-07

Se amplió la regresión de triage para evitar falsos positivos sin ocultar hallazgos: (1) una credencial literal de un artefacto diff solo hereda `THROWAWAY_TEST_CREDENTIAL` cuando su SHA-256 completo coincide con una fixture desechable encontrada en rutas de test, y todas las apariciones del digest están limitadas a tests y al diff/objeto unreachable; (2) los valores de imagen Docker Mythril y los IDs Slither se clasifican solo cuando la estructura de campos demuestra esas funciones. El digest completo se usa únicamente en memoria y no se escribe en la evidencia.

Ejecución completa posterior al cambio: HEAD `214eefa2b41428933518ca4f8c5747aa0b968312`; 25 commits locales, 627 objetos, 399 blobs textuales, 9.122.394 bytes, 27 blobs inalcanzables, 20 rutas eliminadas; sin omisiones binarias ni de tamaño y sin padres faltantes. **0 secretos confirmados, 0 candidatos hex sin clasificar, 0 hallazgos REVIEW; exit 0 / `TRIAGE_COMPLETE`.** El informe todavía marca consulta remota en vivo **BLOCKED por DNS**; esto no cubre cambios remotos, forks ni formatos desconocidos. Prueba DAG/historial 16/16 y typecheck PASS. No se imprimieron valores.
