# Auditoría de secretos en el historial de Git

## Fase 3.6 — escaneo actualizado

**VERIFIED:** el escáner se amplió para clasificar cualquier escalar secp256k1 hexadecimal válido como `HEX_PRIVATE_KEY_CANDIDATE`, sin depender de una dirección asociada. La evidencia versionada `evidence/reports/secret-history-scan.json` debe leerse junto con su campo `head`; el resultado actual cubre objetos locales y registra ese SHA exacto. Los candidatos encontrados no se consideran secretos confirmados: requieren triage.

**Limitación deliberada:** hashes y digests pueden ser escalares válidos. Producen falsos positivos y el proceso termina con código 1 mientras haya candidatos, para impedir que claves genuinas sin dirección acompañante se clasifiquen como hashes. El JSON separa `confirmed_secret_finding_count` de `unresolved_hex_key_candidate_count`. No se muestran valores; solo fingerprints truncados.

**NOT TESTED:** no se verificó GitHub ni clones/forks. **BLOCKED:** la conexión remota no estuvo disponible. Véase `PHASE_3_6_AUDIT_REPORT.md` para cobertura, otras limitaciones y resultado de herramientas.

## Triage post-commit `645f6f9`

**VERIFIED:** análisis ligado al HEAD completo `645f6f9d025c7f9574b51582704d53fb8adac9fe`. `head_commit_in_all_refs: true`; refs locales de seguimiento enumeradas: `refs/remotes/origin/master`. El acceso en vivo a GitHub falló por DNS, así que `remote_refs` en vivo queda vacío y no se afirma que las refs remotas actuales se hayan actualizado.

Los 135 candidatos quedan registrados uno por uno en `evidence/reports/secret-history-scan.json` (`hex_candidate_triage`) con ID, ruta, línea, commits completos, clasificación, justificación y estado. Clasificaciones: 85 `HASH_EVIDENCE`; 14 `ANVIL_BROADCAST_HASH`; 1 `ANVIL_EVENT_TOPIC`; 32 `PUBLIC_SAFE_CODEHASH`; 1 `PUBLIC_LIBRARY_CONSTANT`; 2 `PUBLIC_TEST_DERIVATION`. Todos `VERIFIED`; 0 `REVIEW_REQUIRED`; 0 secretos confirmados. La conclusión se basa en el significado de los campos/valores y sus usos (digest SHA, hashes de transacción/bloque, topic de evento, codeHash canónico, constante de consola y parámetros CREATE2), no solo en que vivan bajo rutas de prueba.

Fecha: 2026-12-01 · Repositorio: `cryptlotto-custody-lab` · HEAD analizado: `6f9df9a` (re-escaneo posterior al commit; el primer escaneo se hizo sobre `47a2b5b` + staging) · Herramienta: `scripts/scan-history.ts` (solo lectura) → `evidence/reports/secret-history-scan.json`.

> Revisión interna con una herramienta propia, **no una auditoría externa**. **No se imprimió ni se guardó ningún valor secreto**: el informe contiene solo detector, ruta, commit corto, número de línea y una huella SHA-256 de 10 caracteres. No se encontró ninguna clave real, así que **no hubo que detenerse ni rotar nada** (el procedimiento de contingencia está en la sección 7).

Clasificación: **PASS / FAIL / BLOCKED / NOT TESTED**.

## 1. Resultado
| Objetivo | Estado | Evidencia |
|---|---|---|
| Escaneo de **todo** el historial (todos los commits, archivos eliminados, objetos no alcanzables, mensajes de commit) | **PASS**: 0 secretos reales | `secret-history-scan.json` |
| Claves privadas, mnemónicos, passphrases, tokens y credenciales | **PASS**: ninguno real (ver clasificación) | ídem |
| Archivos eliminados que conserven secretos | **PASS**: 20 rutas eliminadas (todas de `lib/forge-std/test/`); contienen solo la clave/frase **públicas** de Anvil (sección 3) | ídem |
| `.gitignore` y archivos publicados | **PASS tras corregir un hueco** (sección 4) | `ignore_probes` |
| Verificación de lo publicado en GitHub | **PASS** para lo empujado (un solo ref: `master`); **NOT TESTED** para forks, clones o cachés anteriores y para el escáner de secretos de GitHub | — |
| Prueba de mutación del escáner | **PASS** (sección 5) | — |

## 2. Cobertura
| Dato | Valor |
|---|---|
| Commits (todas las refs) | 4 |
| Objetos en la base de datos / blobs | 371 / 282 (todos leídos como texto; 0 binarios, 0 > 2 MiB) |
| Bytes escaneados | ≈ 2,6 MB |
| Rutas que han existido / eliminadas | 179 / 20 |
| Objetos no alcanzables | 11 (copias intermedias en staging de esta fase; se podan con `git gc --prune=now`; antes de una poda previa había 59, todos residuos de mis pruebas de mutación y versiones intermedias de archivos) |
| Mensajes de commit | escaneados: sin texto parecido a una clave |
| Refs remotas | `refs/heads/master` |
Detectores: bloque PEM, JSON de keystore, frases BIP-39 con checksum válido (12-24 palabras), valores de 32 bytes en hex (clave privada vs hash, cruzando la dirección derivada con todas las direcciones del historial y con las 10 claves públicas de Anvil/Hardhat), tokens (GitHub, AWS, Google, Slack, estilo OpenAI), JWT, URL con credenciales, URL de RPC con clave, `Bearer`, asignaciones `api_key`/`token`, literales de contraseña/passphrase, y nombres de archivo sensibles.

## 2b. Clasificación de los hallazgos (nada se descarta: se reclasifica con su motivo)
| Clase | Nº | Qué es | Veredicto |
|---|---|---|---|
| `HASH_OR_NON_KEY` | 136 | valores de 32 bytes válidos como escalar pero cuya dirección no aparece en ninguna parte: hashes de transacción, digests, `codeHash` (en `evidence/reports/summary.json`, `docs/AMOY_EXECUTION_PLAN.md`, `fixtures/safe-v1.4.1-amoy.json`, fixtures de forge-std…) | **No son claves** |
| `PUBLIC_DEV_KEY` | 7 | la clave y la frase **públicas** de Anvil/Hardhat (cuenta #0 y mnemónico `test … junk`): en `lib/forge-std/test/StdCheats.t.sol` (eliminado de HEAD), en `tests/security/keys.test.ts` y `scripts/scan-history.ts` (solo para demostrar que esas claves se **rechazan**), y en copias no alcanzables de mis pruebas de mutación | **Públicas, no secretas**: publicadas en la documentación de Foundry/Hardhat; no hay nada que rotar |
| `THIRD_PARTY_PUBLIC_CONSTANT` | 2 | URL RPC de Sepolia con clave de Infura que trae `forge-std` v1.10.0 (`src/StdChains.sol`, vendored sin modificar, y su test) | Constante **publicada por el proyecto upstream**, no nuestra y no rotable por nosotros; riesgo bajo |
| `THROWAWAY_TEST_CREDENTIAL` | 6 | constantes de passphrase en `tests/security/*.test.ts` | Valores **desechables de prueba** para keystores temporales que el test borra; ninguna clave real las usa |
| `TEST_VECTOR` | 4 | cadenas sintéticas para probar los escáneres (`user:pw@…`, `Bearer abcdefghij…`) | Vectores de prueba |
| `NOT_A_CREDENTIAL` | 4 | falsos positivos del detector de literales: nombre de la variable de entorno y texto del *prompt* en `src/security/passphrase.ts`, la palabra de estado "PASS" seguida de un identificador en un informe, texto de instrucciones en la plantilla manual | No son valores |
| `REAL_SECRET_SUSPECTED` / `REVIEW` | **0** | — | — |
Nombres de archivo sensibles que alguna vez se confirmaron: solo `src/security/secrets.ts` (coincide por la palabra "secrets"; es código, no un secreto). Nunca hubo `.env`, `.lab-keys/`, `*.pem`, `*.key`, keystores ni mnemónicos.

## 3. Archivos eliminados que conservan algo
`lib/forge-std/test/**` se eliminó en `edeab31` pero **sigue en el historial** (commit `33c0776`): contiene solo la clave/frase **públicas** de Anvil y vectores de prueba de forge-std. Es público por diseño; reescribir el historial no es necesario ni recomendable (cambiaría los hashes ya publicados).

## 4. `.gitignore` y archivos publicados
- **Hallazgo F35-01 (media, corregido):** el archivo `keystore.json` (y variantes `keystore*.json`, `UTC--*`, `wallet*.json`, `*.wallet`, `*.p12`, `*.pfx`, `id_rsa*`, `id_ed25519*`) **no estaba ignorado**; solo lo estaba `.lab-keys/`. Un `git add -A` habría podido subir un keystore cifrado copiado fuera de esa carpeta. Se añadieron los patrones; sondas de `git check-ignore` en `scripts/audit.ts` y `scan-history.ts` (CRITICAL si dejan de estar ignorados).
- Archivos rastreados que están ignorados: **0**. `HEAD` (159 archivos) no contiene `.env` ni `.lab-keys/`. `.env.example` contiene solo marcadores.
- Sondas actuales: `.env`, `.env.local`, `.lab-keys/80002/*`, `keystore.json`, `keystore-owner1.json`, `UTC--…`, `wallet.json`, `mnemonic.txt`, `id.key`, `id_rsa` → **todas ignoradas**.

## 5. Prueba de mutación del escáner
En una **rama temporal local** (borrada después, nunca empujada) planté 4 valores desechables recién generados: una clave privada con su dirección en el mismo archivo, una frase BIP-39 válida, un bloque PEM y un token con formato `ghp_`. El escáner los detectó **los cuatro** (`pem`, `bip39-phrase`, `hex64-key-candidate`, `github-token`), terminó con código **1** y **ninguno de los valores plantados apareció en el informe**. Se podaron después los objetos huérfanos.

## 6. Límites
- Solo la base de datos local; no se puede escanear GitHub más allá de lo empujado. Forks, clones y cachés hechos mientras el repositorio fue público quedan fuera.
- Detección heurística: un formato de secreto propio no se reconocería.
- Los commits llevan el nombre y el correo del autor (dato de privacidad, no un secreto).
- Activar el *secret scanning* y la *push protection* de GitHub es una acción del propietario del repositorio **[OP]**: **NOT TESTED**.

## 7. Procedimiento si algún día aparece una clave real (contingencia)
1. **Detener** el trabajo y no volver a empujar. No pegar el valor en chats, tickets ni informes.
2. **Tratar la clave como comprometida desde el primer push**: transferir cualquier fondo a una dirección nueva (en testnet, descartar la dirección) y **revocar o rotar** el secreto en su origen (clave API: panel del proveedor; clave de wallet: generar otra y migrar; keystore: crear uno nuevo con `npm run keygen` y retirar el anterior; passphrase: cambiarla).
3. Evaluar el alcance con `scripts/scan-history.ts` y `git log --all -S"<huella>"` (por huella, no por valor).
4. **Solo después de rotar**, limpiar el historial con `git filter-repo` o BFG, forzar el push, y pedir a GitHub la purga de cachés y vistas en caché; avisar a quien haya clonado o hecho un fork. Reescribir sin rotar no sirve: el valor ya está expuesto.
5. Registrar el incidente (fecha, alcance, acciones) y añadir la regla correspondiente al escáner y al `.gitignore`.

## 8. Recomendaciones
Ejecutar `npx tsx scripts/scan-history.ts` antes de cada push (hook local opcional); activar secret scanning y push protection en GitHub **[OP]**; mantener claves de laboratorio solo en `.lab-keys/` (ignorado); no sustituir `lib/forge-std` por un fork con claves propias.

## 9. Re-escaneo posterior al commit `6f9df9a` (2026-12-01)
Mismo escáner sobre **todo** el historial incluido `6f9df9a`: **5 commits**, 399 objetos, 297 blobs, 195 rutas que han existido (20 eliminadas), mensajes de commit, 17 objetos no alcanzables (copias en staging). Clases: 136 hashes, 7 públicas de Anvil, 6 constantes desechables de test, 4 no-credencial, 4 vectores sintéticos, 2 constantes de terceros; **0 reales y 0 por revisar**. Sin `.env`, sin keystores, sin mnemónicos propios, sin tokens ni credenciales reales; el commit `6f9df9a` (32 archivos) no contiene nombres sensibles ni líneas con patrones de secreto. Detalle: `PHASE_3_5_INDEPENDENT_AUDIT.md` §11.2-11.3. **Estado: PASS.**
