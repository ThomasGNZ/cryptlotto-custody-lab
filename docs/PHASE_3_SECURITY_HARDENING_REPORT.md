# Fase 3: cierre de bloqueantes de seguridad previos a Polygon Amoy

Fecha: 2026-11-30 · Base: `e77432a801dbc47bf2575a4b01558766bf481ed4` (master) · Entorno: Windows 11, Node 24.19.0, Foundry 1.10.1, anvil local.

> Revisión interna del propio laboratorio; **no es una auditoría externa**. No se usó Polygon Mainnet, ni fondos reales, ni claves productivas; **no se desplegó nada en Amoy ni se envió ninguna transacción**. Las únicas llamadas a Amoy fueron lecturas del preflight. No se tocó CryptLotto de producción. No se compró hardware.

Clasificación: **PASS / FAIL / BLOCKED / NOT TESTED** con evidencia reproducible (comandos en la sección 8). **[OP]** = acción del operador que el laboratorio no puede hacer.

## 1. Resumen de cambios
| Área | Cambio | Archivos |
|---|---|---|
| Claves | Keystores JSON v3 cifrados (scrypt N=2^17), generación exclusiva por `keygen`, marcador `testnet-only`, creación exclusiva (sin sobrescribir), passphrase solo por entorno, directorio ignorado por git | `src/security/keys.ts`, `scripts/keygen.ts`, `.gitignore` |
| `.env` | Carga segura: se **rechaza** un `.env` con claves, mnemónicos, passphrases o contraseñas; el entorno ya no se auto-inyecta con `dotenv/config` | `src/security/envFile.ts`, `scripts/lib/runtime.ts`, `scripts/environment-check.ts`, `.env.example` |
| Deployer | Sin clave en claro: keystore + `LAB_DEPLOYER_ADDRESS_ACK` (dirección financiada confirmada por el operador, comprobada **antes** de tocar la passphrase); deployer ≠ propietarios; claves públicas/triviales rechazadas | `src/security/keys.ts`, `scripts/lib/runtime.ts` |
| Separación dev/prod | Entorno con `PRIVATE_KEY`, `*_PRIVATE_KEY`, `MNEMONIC`, `PROD*/MAINNET*`+`KEY/RPC`… **aborta**; guarda de red intacta | `src/security/keys.ts` |
| Logs/evidencias | `logSafe` y `main` redactan secretos registrados (sin distinguir mayúsculas) y URL; el registrador ya se negaba a escribir secretos registrados | `src/security/secrets.ts`, `scripts/lib/runtime.ts` |
| Preflight Amoy | 9 checks (+1 opcional), 2 proveedores independientes, chain id, bloque, hash de bloque, MCOPY, hashes de código Safe, comisiones; solo 9 métodos de lectura; fallo seguro | `src/preflight/amoy.ts`, `scripts/amoy-preflight.ts` |
| Hardware | `expectedAddress` **obligatorio** en todos los adaptadores (R-03 de Fase 2) | `src/hardware/*.ts` |
| Política | `no-zero-transfer`, `batch-too-large` (25), `empty-batch`, `approval-over-cap` (R-06) | `src/security/txPolicy.ts` |
| Auditoría | Comprobaciones nuevas: claves públicas conocidas en cualquier texto, keystores/passphrases hardcodeados, `.env.example` limpio, preflight sin primitivas de envío, `.lab-keys` ignorado | `scripts/audit.ts` |
| Dependencia vendored | Eliminado `lib/forge-std/test` (contenía la clave pública de Anvil) | `lib/FORGE_STD_TRIMMED.md` |
| Informes | `vitest-results.json` por test, apéndice de trazabilidad, `npm run test:report` | `scripts/summarize-vitest.ts`, `scripts/generate-traceability.ts` |

## 2. Defectos encontrados y corregidos
Verificados por ejecución salvo indicación. Los marcados *(propio)* son errores míos de esta misma fase que mis pruebas detectaron antes de entregar.

| ID | Sev. | Defecto | Cómo se detectó | Corrección |
|---|---|---|---|---|
| H-01 | Alta | El único mecanismo de clave para Amoy era `LAB_FUNDER_PRIVATE_KEY` **en claro** en `.env`/entorno, y `dotenv/config` inyectaba cualquier secreto de `.env` | revisión de `scripts/lib/runtime.ts` | keystore cifrado; `.env` con secretos rechazado; variables de clave en el entorno abortan |
| H-02 | Media | Ninguna validación impedía usar una clave pública conocida (Anvil/Hardhat), trivial o con patrón como deployer | revisión | `assertKeyIsNotInsecure` (10 claves públicas, <2^128, <8 bytes distintos, bloque repetido) |
| H-03 | Media *(propio)* | La regla de passphrases "placeholder" rechazaba passphrases legítimas que *empezaban* por "Lab"/"Test" | `K2`/`K5` fallaron con mi propia passphrase de prueba | regex que solo rechaza passphrases compuestas únicamente de palabras placeholder |
| H-04 | Media *(propio)* | Una clave con patrón `0123456789abcdef`×4 no se detectaba como de baja entropía | test K1 | detección de bloques repetidos (periodos 1-16 bytes) |
| H-05 | Alta *(propio)* | **Lectura del KDF en el campo equivocado**: ethers escribe `Crypto` (no `crypto`); todos los keystores se leían con N=0, así que la comprobación de KDF débil era vacía y un keystore de fuerza por defecto habría sido rechazado | test "DEFAULT strength" | `(j.Crypto ?? j.crypto)`; prueba de extremo a extremo con N=2^17 sin bandera de KDF débil |
| H-06 | Media *(propio)* | La redacción de secretos distinguía mayúsculas (los secretos se guardan en minúscula) | revisión al implementarla; test K7 | redacción sin distinguir mayúsculas |
| H-07 | Media | La conexión de la guarda (`eth_chainId` propio) no tenía timeout: un proveedor que acepta y no responde colgaba el preflight | diseño + test "no responde" | timeout por conexión y por llamada |
| H-08 | Media | El plan gratuito de drpc devolvió `408` intermitentes y el preflight real dio **NO-GO** (falló en seguro, pero era frágil) | **ejecución real** contra Amoy | reintentos acotados (3) solo para errores transitorios; 400 y discrepancias nunca se reintentan; probado con 408/429/503/400 |
| H-09 | Alta *(herramienta)* | **`\b` se convirtió en un carácter backspace literal** en dos regex: (a) el escaneo de claves públicas del auditor **no detectaba** una clave plantada; (b) la lista de errores transitorios del preflight no reconocía 429/503 | prueba de mutación (clave plantada no detectada) y escaneo de caracteres de control | regex corregidas; test `P7` que falla ante cualquier carácter de control en el código/documentación rastreados |
| H-10 | Baja | `lib/forge-std/test` (vendored) contenía la clave pública de Anvil → falsos positivos en escáneres | `git grep` | directorio eliminado y documentado |
| H-11 | Media | `expectedAddress` era opcional: sin él solo se verificaba coherencia con la dirección que informa el propio dispositivo (R-03) | revisión | obligatorio y comprobado; tests para los 4 firmantes |
| H-12 | Baja | La política permitía transfers de importe 0 (envenenamiento de direcciones), batches ilimitados y aprobaciones sin tope (R-06) | revisión | reglas y tests |

Modificación de tests existentes: `tests/hardware/adapters.test.ts` y `tests/audit/p3-decoder-hardware-evidence.test.ts` se ajustaron **solo** para pasar el nuevo parámetro obligatorio `expectedAddress` (endurecimiento deliberado de la API, H-11); se añadió un test que comprueba que omitirlo falla. Ningún test se debilitó ni se eliminó.

## 3. Pruebas ejecutadas y resultados
| Suite | Comando | Resultado |
|---|---|---|
| Solidity | `forge build`, `forge test` | build OK · **17 PASS / 0 FAIL** |
| Tipos | `npm run typecheck` | **PASS** (sin errores) |
| Todo vitest | `npm run test:report` | **150 PASS / 0 FAIL / 0 NOT TESTED** en 22 archivos (103 previos + 47 nuevos) |
| Seguridad + unitarias | `npm run test:security` | **36 PASS / 0 FAIL** |
| Auditoría estática | `npx tsx scripts/audit.ts` | **0 CRITICAL / 0 WARNING / 19 INFO** |
| Evidencias CUS-002 | `npm run evidence:report` | 17 registros: 15 PASS, 2 NOT TESTED (TEST-015 y TEST-018 completos); 0 afirman hardware |
| Matriz hardware | `npm run hardware:matrix` | 56 entradas, **56 NOT TESTED**, 0 validadas |
| Preflight real (solo lectura) | `npm run preflight:amoy` | NO-GO (408 de drpc) → **GO** → **GO** (ver 4) |

Pruebas nuevas (47): claves y entorno (15), CLI `keygen` + ruta 80002 de `labRuntime` contra anvil que informa 80002 (5), preflight (20), regresión de política y de puntos de envío (5), higiene de código (1), adaptadores (+1).

**Prueba de mutación de la auditoría:** plantar una clave pública de Anvil, una passphrase hardcodeada y un JSON de keystore → los tres detectados (CRITICAL); tras retirarlos → 0 críticos.

Cobertura de los temas pedidos en "Auditoría de seguridad" (revisión nueva; las pruebas de Fase 2 se re-ejecutaron como regresión, todas PASS):
| Tema | Estado |
|---|---|
| Network Guard en todos los puntos de envío | PASS: `installSafeInfra`, `fundLocal`, `deployLabSafe`, `connectLabSafe` rechazan proveedores no protegidos (P6); `scripts/audit.ts` verifica que cada archivo que envía referencia la guarda o `labRuntime`; el preflight no referencia primitivas de envío |
| EIP-712 / SafeTx, MultiSend, CALL/DELEGATECALL, allowances, modules/guards, firmas inválidas | PASS (regresión: TEST-004..014, sondas P2/P3/P4) + reglas nuevas de política |
| Errores de hardware | PASS (plomería con clientes falsos, **no hardware**): sin degradación silenciosa a blind-hash, `expectedAddress` obligatorio |
| Evidence Recorder | PASS: incompletas ⇒ NOT TESTED, commit en cada registro, URL redactadas, rechazo de secretos registrados |
| Protección de secretos | PASS con límites (sección 5) |

## 4. Preflight real de Amoy (solo lectura; `transactions_sent: 0`)
| UTC | Proveedores | Veredicto | Checks |
|---|---|---|---|
| 19:37:37 | publicnode + drpc | **NO-GO** | 7/9: C06 y C09 → `408` del plan gratuito (fallo seguro correcto) |
| 19:38:58 | publicnode + drpc | **GO** | 9/9 |
| 19:52:07 | publicnode + tenderly | **GO** | 9/9 |
Hallazgos: **MCOPY se ejecuta en Amoy [V]**; los 8 hashes de código Safe coinciden entre dos operadores distintos, el fixture y `safe-deployments` [V]; hashes de bloque idénticos entre operadores [V]; `gasPrice` ≈ 81,5 gwei, `baseFee` ≈ 30 gwei [V, volátil]. Informes: `evidence/reports/amoy-preflight-*.json`.

## 5. Evidencias generadas
`evidence/reports/`: `phase-3-command-log.txt` (comandos y códigos de salida), `vitest-results.json` (150 tests con resultado individual, commit y Node), tres `amoy-preflight-*.json`, `summary.json`, `CUS-002-compliance-matrix.md`, `hardware-matrix.json`, `audit.json`, `gas-measured-local.json`; `docs/TEST_TRACEABILITY_MATRIX.md` (regenerada, con anexo por test y preflight). Los registros por test (`evidence/test-results/`) se regeneran en cada ejecución y no se versionan. Ningún informe contiene claves, passphrases ni URL completas (escáner + auditoría).

## 6. Riesgos pendientes
1. **Passphrase y claves en memoria**: visibles a malware o a otros procesos del mismo usuario; no es HSM. En Windows no se aplican permisos 0600 (ACL del perfil) [N: no probado].
2. **Fuerza de la passphrase** solo heurística; sin rotación/backup/revocación de claves.
3. El marcador `testnet-only` es una barrera contra errores, no una prueba criptográfica de origen.
4. **Un RPC mentiroso que miente igual en ambos proveedores** no es detectable; el preflight es una fotografía puntual y debe repetirse justo antes de ejecutar.
5. Reintentos y límites de tasa de RPC públicos gratuitos; el RPC "oficial" `rpc-amoy.polygon.technology` sigue sin resolver desde este entorno.
6. El camino viem/protocol-kit con un RPC que miente: firma con el chainId que informa el RPC y la guarda bloquea el envío [V]; qué chainId firmaría viem **no** se verificó (solo ethers [V]).
7. `PowerShell Read-Host` y el manejo real de la passphrase en el shell del operador: **NOT TESTED** (manual).
8. Software de propietarios = claves de software: **ninguna validación de hardware** (56/56 NOT TESTED).
9. TEST-001, 002, 016 y posteriores al 018: **NOT TESTED** (texto del Documento 11 no proporcionado).
10. Sin análisis estático dedicado de Solidity (Slither/Mythril).

## 7. Bloqueantes restantes antes de una ejecución controlada
| # | Bloqueante | Tipo |
|---|---|---|
| B-1 | Aprobación explícita de este informe y del plan | **[OP]** |
| B-2 | Ejecutar `keygen` con una passphrase tuya, financiar el deployer (≈ 1 POL de testnet) y fijar `LAB_DEPLOYER_ADDRESS_ACK` | **[OP]** |
| B-3 | Elegir el par de RPC (recomendado publicnode + tenderly) | **[OP]** |
| B-4 | **Arnés de ejecución en Amoy con evidencia** (paso 6 del plan): los tests CUS-002 corren hoy sobre anvil local; no existe aún un runner que registre `network: Polygon Amoy` | **BLOCKED** (por implementar) |
| B-5 | Asistente de ensayo con fork de Amoy (`fundLocal` solo admite 31337) | **BLOCKED** (opcional pero recomendado) |

Resueltos en esta fase: MCOPY en Amoy (verificado), persistencia cifrada de claves, validaciones fail-closed del deployer, preflight con dos proveedores.

## 8. Reproducibilidad
```powershell
forge build; forge test
npm run typecheck
npm run test:report          # 150 tests -> evidence/reports/vitest-results.json
npm run test:security
npm run evidence:report
npx tsx scripts/audit.ts
npx tsx scripts/generate-traceability.ts
$env:AMOY_RPC_PRIMARY="https://polygon-amoy-bor-rpc.publicnode.com"; $env:AMOY_RPC_SECONDARY="https://polygon-amoy.gateway.tenderly.co"; npm run preflight:amoy   # solo lectura
```

## 9. Evaluación: ¿listo para comenzar la ejecución controlada en Amoy?
**Condicionado; todavía no.**
- **Listo** (tras tu aprobación y las acciones [OP] B-2/B-3): los pasos 1 a 5 del plan: generar keystore, financiar, preflight GO, desplegar el Safe 3/5 con los 5 propietarios del keystore y los contratos de laboratorio. Las barreras de claves, entorno, red y preflight están implementadas y probadas; el preflight real ya da GO con dos operadores y MCOPY funciona.
- **No listo:** el paso 6 (subconjunto de CUS-002 en Amoy con evidencia propia) por B-4. Recomiendo implementarlo y ensayarlo con un fork (B-5) **antes** de gastar gas.
- Aunque se ejecute en Amoy, seguirá siendo validación con claves de software: **no** sustituye las pruebas con Keystone, Ledger y Trezor.

**No avanzo a Amoy.** Espero tu revisión de este informe y tu aprobación explícita de la siguiente fase.
