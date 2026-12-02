# Auditoría de secretos e historial Git

## Resultado vigente

**VERIFIED:** `evidence/reports/secret-history-scan.json` es la evidencia generada por `scripts/scan-history.ts`. Su campo `head` contiene el SHA completo del árbol escaneado; el artefacto se publica en el commit siguiente porque un archivo no puede incluir de forma estable el hash del commit que contiene su propia versión. El commit escaneado, la cobertura y el resultado están registrados dentro del JSON.

**VERIFIED:** en esa ejecución se encontraron 135 ocurrencias de candidatos hexadecimales que son escalares secp256k1 válidos. Se triagearon todas: 85 `HASH_EVIDENCE`, 14 `ANVIL_BROADCAST_HASH`, 1 `ANVIL_EVENT_TOPIC`, 32 `PUBLIC_SAFE_CODEHASH`, 1 `PUBLIC_LIBRARY_CONSTANT` y 2 `PUBLIC_TEST_DERIVATION`. Hay 112 valores distintos con historial de commits; no se informó ningún secreto confirmado ni candidato sin clasificar. `TRIAGE_COMPLETE` significa que los candidatos detectados recibieron una clasificación sustentada; no significa que la heurística pruebe la ausencia absoluta de secretos.

**VERIFIED:** el código hexadecimal se considera candidato cuando es un escalar secp256k1 válido, sin exigir que su dirección derivada aparezca en el historial. Los valores no se almacenan ni imprimen. La evidencia usa identificadores opacos abreviados, rutas, líneas, commits y blobs.

## Safe codehash

La clasificación `PUBLIC_SAFE_CODEHASH` ya no depende de la ruta del archivo ni de la presencia de cualquier fila Markdown. Requiere formato de 32 bytes, campo estructural `codeHash`, contrato y dirección asociados, y coincidencia exacta de cadena 80002, versión 1.4.1, contrato, dirección y codehash entre el paquete fijado `@safe-global/safe-deployments` y el fixture versionado. Los ocho registros del paquete coinciden con el fixture (**VERIFIED**, comprobación local). Los 32 resultados son ocurrencias triageadas; varias apariciones pueden representar el mismo valor.

Las pruebas negativas rechazan valores arbitrarios en una tabla con aspecto de Safe, tablas genéricas, direcciones o versiones incorrectas y formatos malformados. Las positivas cubren el esquema JSON y el encabezado español del plan. Las apariciones históricas del mismo valor solo heredan la clasificación después de que otra aparición haya validado ese valor contra el registro confiable; la ruta, por sí sola, nunca eleva la clasificación.

## Trazabilidad

`hex_candidate_history` deriva la cronología de snapshots de árboles completos de commits alcanzables desde las refs locales. Cada aparición incluye commit completo, ruta, blob completo y línea. Distingue `FIRST_APPEARANCE`, `FIRST_APPEARANCE_UNVERIFIED`, `REAPPEARED_AFTER_REMOVAL`, `ADDED_AT_PATH`, `PERSISTED`, `MODIFIED_BLOB`, `DISAPPEARED_FROM_PATH` y `REMOVED_FROM_HISTORY`. Cada valor expone `ancestryComplete`; con padres relevantes ausentes, `firstCommit` queda `null` y no se declara una introducción verificada.

Un blob asociado a un commit no se interpreta como prueba de introducción. La primera aparición se determina comparando el valor con los árboles de todos los padres. Los objetos no alcanzables se escanean como blobs, pero no se les atribuye una fecha o commit cuando no existe una relación de árbol alcanzable que lo demuestre. El inventario registra 17 blobs inalcanzables disponibles localmente; cero blobs binarios o mayores de 2 MiB se omitieron.

## Cobertura y límites

**VERIFIED:** el escaneo post-commit cubre la instantánea identificada por el SHA completo en `head`. El objeto `coverage` del JSON es la fuente autoritativa para los conteos de commits, objetos, blobs, bytes, rutas y omisiones; registra además la cobertura de padres y separa las refs locales de la consulta remota. En la ejecución no se omitieron blobs binarios ni mayores de 2 MiB; se identificaron 17 blobs inalcanzables. El escáner terminó con código 0 porque no quedaron candidatos sin clasificar ni hallazgos de secreto confirmado. El JSON conserva `secrets_printed: false`.

**BLOCKED:** la consulta viva `git ls-remote` falló por DNS (código 128). `remote_refs` queda vacío. La ref local `refs/remotes/origin/master` es solo una referencia local de seguimiento y no confirma el estado actual de GitHub.

**NOT TESTED:** forks, clones, cachés externos, archivos binarios u objetos mayores que el límite (en esta ejecución no hubo omisiones), hardware físico y formatos de secreto no reconocidos por los detectores.

La detección sigue siendo heurística: incluye PEM, keystore JSON, mnemónicos BIP-39 ingleses con checksum, escalares hexadecimales, patrones de tokens y credenciales, passphrases y nombres de archivos sensibles. No existe garantía de detectar formatos personalizados o secretos cifrados desconocidos.

## Estados de herramientas relacionadas

- **BLOCKED — Slither:** el ejecutable no está disponible en este entorno. Los 11 hallazgos de ejecuciones previas son **REPORTED**, no reproducidos en esta remediación.
- **BLOCKED — Mythril:** el ejecutable no está disponible. Los dos Low y los timeouts anteriores de TestToken/TestBatch son **REPORTED**; esos contratos no se declaran libres de vulnerabilidades.
- **BLOCKED — Anvil:** no está disponible. Las pruebas EVM y de Safe que lo requieren no se ejecutaron.
- **NOT TESTED — hardware físico:** las pruebas de adaptadores con mocks no constituyen evidencia de una firma con un dispositivo físico.

## Contingencia

Si una ejecución futura encuentra un secreto confirmado, detener cualquier publicación, no copiar el valor a informes o chats, tratarlo como comprometido, rotarlo en su origen y evaluar el alcance antes de cualquier limpieza del historial. No reescribir historial como sustituto de rotación.
