# Fase 3: cierre de bloqueantes de seguridad previos a Polygon Amoy (informe completo)

Fechas: 2026-11-30 (primera pasada, commit `edeab31`) y 2026-12-01 (segunda pasada, esta entrega) · Entorno: Windows 11, Node 24.19.0, Foundry 1.10.1, anvil local.

> **Nota sobre la base.** El encargo de la segunda pasada indicaba como base `e77432a`, pero `master` ya contenía `edeab31` (primera pasada de la Fase 3, publicada). No rehice lo existente: contrasté cada punto del encargo con `edeab31`, **mantuve lo que ya cumplía** (con su evidencia) y **cerré las carencias**. Cada apartado indica qué era nuevo.
>
> Revisión interna del propio laboratorio; **no es una auditoría externa**. No se usó Polygon Mainnet, ni fondos reales, ni claves productivas; **no se desplegó nada en Amoy ni se envió ninguna transacción**; las únicas llamadas a Amoy son lecturas del preflight. No se tocó CryptLotto de producción. No se compró ni simuló hardware físico.

Clasificación: **PASS / FAIL / BLOCKED / NOT TESTED** con evidencia reproducible (sección 8). **[OP]** = acción del operador que el laboratorio no puede hacer.

## 1. Cumplimiento del encargo, punto por punto
| # | Requisito | Estado | Qué había / qué se añadió | Evidencia |
|---|---|---|---|---|
| 1 | Sin `LAB_FUNDER_PRIVATE_KEY` en claro; keystores JSON v3 cifrados | **PASS** | (1ª pasada) keystores scrypt N=2^17, marcador testnet-only, `.env` con secretos rechazado, entorno con claves aborta | `tests/security/keys*.test.ts`, `keygen-runtime` |
| 1 | Passphrase pedida en tiempo de ejecución; no guardada | **PASS** (automatizado) · *nuevo* | Antes: solo variable de entorno. Ahora: **prompt oculto** en terminal (el entorno se ignora y se elimina); sin terminal solo `LAB_KEYSTORE_PASSPHRASE`, que se **borra del entorno** al leerla, incluso si se rechaza; doble entrada al crear | `passphrase-corruption.test.ts` (6) |
| 1 | Pruebas: cifrado, descifrado, contraseña incorrecta, corrupción, recuperación entre procesos | **PASS** · *nuevo* | 12 variantes de corrupción (vacío, no-JSON, truncado, binario, ciphertext/MAC alterados, versión, falta `Crypto`, cifrado, salt, dirección, sin marcador) + manifiesto corrupto/incompleto + archivo ausente; recuperación entre procesos con `keygen` → otro proceso | `passphrase-corruption.test.ts` (13), `owners-recovery.test.ts` |
| 2 | Persistencia cifrada de los 5 owners; solo direcciones en evidencias | **PASS** · *nuevo* | Los owners viven en `.lab-keys/80002/owner-1..5.json`; `scripts/owners-recovery-check.ts` escribe `owners-recovery-<chain>-<UTC>.json` **solo con direcciones** (y falla si apareciera un secreto registrado) | `owners-recovery.test.ts` |
| 2 | Recuperación entre ejecuciones; 3 de 5 tras reiniciar | **PASS** · *nuevo* | Procesos separados: (1) `keygen`, (2) `create-test-safe`, (3) proceso nuevo recupera y firma con **las 10 combinaciones 3-de-5** (off-chain y `checkNSignatures` on-chain, sin transacción), (4) otro proceso nuevo ejecuta una con `--execute` en la cadena local y el nonce avanza en 1 | `owners-recovery.test.ts` (O2) |
| 2 | Una recuperación incompleta nunca es PASS | **PASS** · *nuevo* | `evaluateRecovery`: **FAIL** si algo comprobado es incorrecto (owner ausente/corrupto, dirección distinta, Safe con otros owners, subconjunto que no firma); **NOT TESTED** si está incompleta (sin Safe, sin firma, <10 subconjuntos); PASS solo con todo. Barrido de mutaciones y pruebas por proceso (sin Safe → exit 2; passphrase errónea, archivo ausente, keystore corrupto, Safe ajeno → exit 1) | `owners-recovery.test.ts` (O1, O3) |
| 3 | `scripts/amoy-preflight.ts` real, 2 proveedores, chain id, bloque, bytecode, hashes Safe, MCOPY, gas y fee history, abortar, sin transacciones | **PASS** · *fee history nuevo* | (1ª pasada) C01-C09 + C11 opcional. **Nuevo: C10 `eth_feeHistory`** sobre una ventana histórica fija: forma válida, valores en rango e **idéntica en ambos proveedores**. Solo 9 métodos de lectura | `amoy-preflight.test.ts` (23), 4 ejecuciones reales |
| 4 | Hardware: `expectedAddress` obligatorio (R-03) | **PASS** | (1ª pasada) obligatorio y comprobado en los 4 firmantes | `adapters.test.ts` |
| 4 | El dispositivo corresponde al propietario esperado; una firma no vale solo por coincidir con la dirección del propio dispositivo | **PASS** · *nuevo* | `assertDeviceMatchesOwner` / `signAsBoundOwner`: el owner esperado debe estar en la lista **on-chain** del Safe; el dispositivo debe derivar esa dirección en la ruta indicada; la firma se re-verifica contra el owner esperado y contra la lista | `ownership.test.ts` (6) |
| 4 | Tests físicos siguen NOT TESTED | **NOT TESTED** (56/56) | Sin cambios; ninguna prueba se presenta como validación de hardware | `hardware-matrix.json` |
| 5 | Motor de políticas: allowances, importe cero, batches, CALL/DELEGATECALL, modules y guards; limitaciones documentadas | **PASS** · *ampliado* | Nuevas reglas: DELEGATECALL solo a destinos permitidos aun con `allowDelegateCall`, modules/guards/fallback refusados incluso con `allowAdmin`, `no-native-value` para cualquier llamada con valor. Todas las funciones de administración probadas una a una. **Limitaciones en `docs/POLICY_ENGINE.md`** | `p8-policy-completeness.test.ts` (29) y regresión |
| 6 | Documentación actualizada; corregir recuentos históricos y la nota de cambios sin commit | **HECHO** · *nuevo* | `EXECUTION_STATUS.md` reescrito (tabla rota y recuentos históricos), `PHASE_2_AUDIT_REPORT.md` y `phase-2-audit.json` (decían "sin commitear"), este informe, la matriz y el plan | — |
| 7 | Pruebas locales completas; regresión por corrección; no PASS sin ejecución completa | **PASS** | 224 vitest + 17 forge; cada corrección tiene prueba; las sondas de política se ejecutaron **antes** del arreglo | sección 3 y 8 |

## 2. Defectos y carencias encontrados y corregidos
**Primera pasada (`edeab31`)**: H-01 … H-12 (clave en claro en `.env`, validación de claves inseguras, regex de passphrase, claves de bloque repetido, **KDF leído del campo equivocado**, redacción sensible a mayúsculas, timeouts de conexión, reintentos acotados ante `408` reales de Amoy, **`\b` convertido en backspace** en dos regex, `forge-std/test` con clave pública, `expectedAddress` opcional, política de importe 0/batch/tope). Detalle en el historial de git y en `phase-3-command-log.txt`.

**Segunda pasada (esta entrega)**: los marcados *(propio)* son errores de mi código nuevo que mis pruebas detectaron antes de entregar.
| ID | Sev. | Defecto | Cómo se detectó | Corrección |
|---|---|---|---|---|
| H-13 | Media | La passphrase solo se aceptaba por variable de entorno (no se "solicitaba" y quedaba heredable por procesos hijos) | contraste con el encargo | prompt oculto; la variable se elimina del entorno tras leerla |
| H-14 | Alta *(propio)* | `readPassphrase` en modo creación (doble entrada) perdía la segunda línea cuando la entrada ya estaba almacenada: se colgaba | test `R1` (timeout) | una sola interfaz `readline` para todas las líneas |
| H-15 | Media *(propio)* | Si la passphrase se rechazaba (vacía/débil) la variable **no** se borraba | test `R1` | se borra antes de validar |
| H-16 | Media | Un manifiesto o keystore con JSON corrupto podía escapar como `SyntaxError` crudo; manifiesto sin validar su contenido | revisión + tests `R2` | `KeyPolicyError` con mensaje limpio; manifiesto debe listar 5 owners y deployer |
| H-17 | Alta | No existía forma verificable de comprobar que los 5 owners se recuperan y que 3-de-5 firma tras reiniciar, ni de impedir que una recuperación parcial se registrara bien | contraste con el encargo | `ownerRecovery` + `owners-recovery-check` con veredicto honesto (arriba) |
| H-17b | Media *(propio)* | `--execute` usaba un owner sin fondos como ejecutor; ante un error en la fase del Safe los mensajes eran engañosos ("no se pudo recuperar") y con un Safe ajeno el SDK ocultaba la discrepancia de owners | tests `O2/O3` | ejecuta el deployer (financiado); fases separadas; si los owners difieren se informa la discrepancia sin intentar firmar |
| H-18 | Media | El preflight no comparaba `eth_feeHistory` (solo `gasPrice`/`baseFee` del tip) | contraste con el encargo | C10 (ventana fija de 4 bloques, forma, rango e igualdad entre proveedores) |
| H-19 | Media | Nada verificaba que el **dispositivo** fuera el propietario esperado del Safe | contraste con el encargo | `ownership.ts` + tests |
| H-20 | Alta | **`allowDelegateCall=true` no restringía el destino**: con la opción activada, un DELEGATECALL a cualquier dirección dejaba de ser un hallazgo en llamadas internas | sonda `P8` (falló antes del arreglo) | solo destinos permitidos (por defecto MultiSend canónicos) |
| H-21 | Media | `allowAdmin=true` permitía también `enableModule`, `setGuard`, `setModuleGuard` y `setFallbackHandler` (un módulo ejecuta **sin firmas**) | sonda `P8` (4 fallos antes) | regla `no-module-guard-fallback` aparte |
| H-22 | Media | `msg.value` sobre una llamada que no era un envío de ETH (transfer, approve, admin, desconocida) no se marcaba | sonda `P8` (falló antes) | `no-native-value` para cualquier llamada con valor |
| H-23 | Baja | Documentación desactualizada: "sin commitear" (informe y JSON de Fase 2), tabla rota y recuentos por fase en `EXECUTION_STATUS.md` | revisión | corregida |

Las sondas de política `P8` se ejecutaron **antes** del arreglo: 6 fallos + 1 (valor nativo), conservadas en `evidence/reports/phase-3-policy-probes-before-fix.txt`.

Modificación de tests existentes (primera pasada): `adapters.test.ts` y `p3-...` solo pasan el parámetro obligatorio `expectedAddress`. En esta pasada la **única modificación de tests existentes** fue en `amoy-preflight.test.ts`: los identificadores de check (el nuevo C10 desplazó el de financiación del deployer a C11) y la lista esperada en la ruta GO; ningún test se debilitó ni se eliminó. Todo lo demás son pruebas adicionales.

## 3. Pruebas ejecutadas y resultados
| Suite | Comando | Resultado |
|---|---|---|
| Solidity | `forge build`, `forge test` | build OK · **17 PASS / 0 FAIL** |
| Tipos | `npm run typecheck` | **PASS** |
| Todo vitest | `npm run test:report` | **224 PASS / 0 FAIL / 0 NOT TESTED** en 26 archivos (150 previos + 74 nuevos) |
| Seguridad + unitarias | `npm run test:security` | **72 PASS / 0 FAIL** |
| Auditoría estática | `npx tsx scripts/audit.ts` | **0 CRITICAL / 0 WARNING / 20 INFO** |
| Evidencias CUS-002 | `npm run evidence:report` | 17 registros: 15 PASS, 2 NOT TESTED (TEST-015 y TEST-018 completos); 0 afirman hardware |
| Matriz de hardware | `npm run hardware:matrix` | 56 entradas: **56 NOT TESTED**, 0 validadas |
| Preflight real (solo lectura) | `npm run preflight:amoy` | 4 ejecuciones: NO-GO (408 de drpc) → GO → GO → **GO 10/10** (con fee history) |
Pruebas nuevas (74): passphrase y corrupción 19, recuperación de owners 17 (7 unitarias + 10 con procesos separados), preflight +3 (fee history), vinculación dispositivo-owner 6, política 29.

**Aclaración de una ejecución:** en un primer intento, 2 pruebas de procesos separados fallaron con `status: null` (timeout) porque el reloj del equipo saltó ~21 h a mitad de la ejecución (hibernación). No era un defecto del código: se repitió el archivo y pasó 17/17 (190 s). No se tocó ninguna prueba.

Mutaciones de la auditoría (planto un problema y compruebo que se detecta): clave pública de Anvil, passphrase hardcodeada, JSON de keystore y lectura directa de `LAB_KEYSTORE_PASSPHRASE` en `src/` → los cuatro detectados (CRITICAL); tras retirarlos, 0 críticos.

## 4. Preflight real de Amoy (solo lectura; `transactions_sent: 0`)
| UTC | Proveedores | Veredicto | Checks |
|---|---|---|---|
| 2026-11-30 19:37 | publicnode + drpc | **NO-GO** | 7/9 (C06, C09: `408` del plan gratuito; fallo seguro) |
| 2026-11-30 19:38 | publicnode + drpc | **GO** | 9/9 |
| 2026-11-30 19:52 | publicnode + tenderly | **GO** | 9/9 |
| 2026-12-01 17:23 | publicnode + tenderly | **GO** | **10/10** (incluye fee history idéntico en 4 bloques) |
Hallazgos: MCOPY funciona en Amoy; los 8 hashes de código Safe coinciden entre operadores, el fixture y `safe-deployments`; `gasPrice` ≈ 80 gwei, `baseFee` ≈ 30 gwei (volátil).

## 5. Evidencias generadas
`evidence/reports/`: `phase-3b-command-log.txt` (comandos y códigos de salida de esta pasada; `phase-3-command-log.txt` es el de la primera), `vitest-results.json` (224 tests con resultado individual, commit y Node), cuatro `amoy-preflight-*.json`, `phase-3-policy-probes-before-fix.txt`, `summary.json`, `CUS-002-compliance-matrix.md`, `hardware-matrix.json`, `audit.json`, `gas-measured-local.json`. `docs/TEST_TRACEABILITY_MATRIX.md` se **regenera** desde los resultados reales e incluye la tabla requisito → pruebas → estado. Los informes de recuperación de owners (`owners-recovery-*.json`) solo contienen direcciones públicas. Los registros por test (`evidence/test-results/`) se regeneran y no se versionan.

## 6. Riesgos pendientes
1. **Passphrase y claves en memoria**: visibles a malware o a otros procesos del mismo usuario durante la ejecución; no es HSM. Sin terminal se admite la variable de entorno (se borra al leerla, pero existió).
2. **El prompt oculto en una terminal real de Windows (TTY) no se ha probado**: solo con flujos simulados y procesos sin terminal. **NOT TESTED (manual).**
3. En Windows los permisos 0600 no se aplican (ACL del perfil) [NOT TESTED].
4. Fuerza de la passphrase solo heurística; sin rotación, revocación ni copia de seguridad gestionada.
5. El marcador `testnet-only` es una barrera contra errores, no una prueba criptográfica de origen.
6. Un RPC que mienta igual en ambos proveedores no es detectable; el preflight es una fotografía puntual y debe repetirse antes de ejecutar. El RPC "oficial" `rpc-amoy.polygon.technology` sigue sin resolver desde este entorno.
7. Qué chainId firmaría viem con un RPC mentiroso no se verificó (solo ethers); la guarda bloquea el envío en ambos casos.
8. Los owners son claves de software: **ninguna validación de hardware**; qué muestran las pantallas sigue desconocido. La vinculación dispositivo-owner está probada solo con clientes simulados.
9. Motor de políticas: **limitaciones listadas en `docs/POLICY_ENGINE.md`** (consultivo y no vinculante; no ve módulos ya activos ni transacciones lanzadas por módulos; decodificador de lista cerrada; sin límites acumulados; listas estáticas).
10. TEST-001, 002, 016 y los posteriores al 018: **NOT TESTED** (texto del Documento 11 no proporcionado).
11. Sin análisis estático dedicado de Solidity (Slither/Mythril).

## 7. Bloqueantes restantes
| # | Bloqueante | Tipo |
|---|---|---|
| B-1 | Revisión de este informe y aprobación expresa de la fase de Amoy | **[OP]** |
| B-2 | Ejecutar `keygen` con tu passphrase (prompt), financiar el deployer (≈ 1 POL de testnet) y fijar `LAB_DEPLOYER_ADDRESS_ACK` | **[OP]** |
| B-3 | Elegir el par de RPC (recomendado publicnode + tenderly) | **[OP]** |
| B-4 | Arnés que ejecute un subconjunto de CUS-002 **en Amoy** con evidencia `network: Polygon Amoy` (hoy los tests CUS-002 corren sobre anvil local) | **BLOCKED** (por implementar) |
| B-5 | Asistente de ensayo con fork de Amoy (`fundLocal` solo admite 31337) | **BLOCKED** (opcional, recomendado) |
| B-6 | Probar el prompt de passphrase en una terminal real | **[OP]**, manual |

Resueltos: MCOPY en Amoy, persistencia cifrada de claves y owners, recuperación verificable entre procesos, validaciones fail-closed del deployer, preflight de dos proveedores con fee history.

## 8. Reproducibilidad
```powershell
forge build; forge test
npm run typecheck
npm run test:report          # 224 tests -> evidence/reports/vitest-results.json
npm run test:security
npm run evidence:report
npx tsx scripts/audit.ts
npx tsx scripts/generate-traceability.ts
$env:AMOY_RPC_PRIMARY="https://polygon-amoy-bor-rpc.publicnode.com"; $env:AMOY_RPC_SECONDARY="https://polygon-amoy.gateway.tenderly.co"; npm run preflight:amoy   # solo lectura
```
Para recuperar los owners tras reiniciar (cuando exista el keystore): `$env:LAB_SAFE_ADDRESS="0x..."; npm run owners:recovery` (pide la passphrase; solo lecturas; código de salida 0 = PASS, 1 = FAIL, 2 = NOT TESTED).

## 9. Evaluación: ¿listo para comenzar la ejecución controlada en Amoy?
**Condicionado; todavía no.**
- **Listo** (tras tu aprobación y las acciones [OP] B-2/B-3): pasos 1-5 del plan (generar keystore, financiar, preflight GO, desplegar Safe 3/5 con los owners persistidos y los contratos de laboratorio) y la comprobación de recuperación de owners con solo lecturas.
- **No listo:** el paso 6 (subconjunto de CUS-002 en Amoy con evidencia propia) por B-4; recomiendo implementarlo y ensayarlo con fork (B-5) antes de gastar gas.
- Aunque se ejecute en Amoy seguirá siendo validación con claves de software: **no** sustituye las pruebas con Keystone, Ledger y Trezor.

**No avanzo a Amoy.** Espero tu revisión y tu aprobación expresa.


## Fe de erratas (Fase 3.5, 2026-12-01)
En la sección 1 se afirma que la recuperación de owners es PASS solo cuando todo se cumple. La auditoría de la Fase 3.5 encontró que **no exigía threshold = 3** (un Safe con threshold 1 o 2 y los owners correctos se registraba PASS) y que **no verificaba el nonce**. Corregido en la Fase 3.5 (F35-02/F35-03, con 7 pruebas nuevas ejecutadas antes y después). Ver `docs/PHASE_3_5_INDEPENDENT_AUDIT.md`, sección 4.
