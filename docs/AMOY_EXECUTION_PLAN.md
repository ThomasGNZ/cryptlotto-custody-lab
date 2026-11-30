# Plan de ejecución en Polygon Amoy (NO EJECUTADO)

**Estado: solo plan. No se ha enviado ninguna transacción a Amoy ni se ha usado ninguna clave.** La única interacción con Amoy hasta ahora fueron lecturas `eth_chainId` / `eth_getCode` (Fase 3 del laboratorio) para copiar el bytecode público de Safe. Nada de este plan se ejecuta sin la revisión y aprobación explícitas descritas en la sección 11.

Clasificación usada: **[V]** verificado mediante ejecución local · **[E]** revisado estáticamente · **[I]** inferido / supuesto · **[N]** no probado · **[B]** bloqueado hasta cumplir un requisito.

## 1. Red
| Campo | Valor |
|---|---|
| Chain ID | 80002 (Polygon Amoy testnet) |
| RPC primario | `https://polygon-amoy-bor-rpc.publicnode.com` [V: responde y reporta 80002 desde este entorno, 2026-11-30] |
| RPC oficial `https://rpc-amoy.polygon.technology` | [V: **no resolvió DNS** desde este entorno el 2026-11-30]; reintentar antes de ejecutar |
| RPC secundario (solo lecturas cruzadas) | por definir; debe ser un proveedor distinto del primario [N] |
| Explorador | https://amoy.polygonscan.com (verificar dirección y disponibilidad) [N] |
| Token nativo de gas | POL de testnet, sin valor económico [I] |
| Guarda del laboratorio | `LAB_CHAIN_ID=80002`; `src/security/networkGuard.ts` verifica `eth_chainId` en vivo al conectar y antes de cada llamada de envío [V] |
| URL con credenciales/clave de API | **Rechazadas** por la guarda: usar proveedor sin clave en la ruta o inyectar la clave fuera de la URL [V] |

## 2. Contratos Safe oficiales (v1.4.1, SafeL2)
Direcciones canónicas publicadas en `@safe-global/safe-deployments` 1.37.67 para la red 80002. Los hashes del fixture coinciden con los hashes publicados por el paquete (test `B-A`) [V], y con el `eth_getCode` leído de Amoy el 2026-11-30 [V].

| Contrato | Dirección | codeHash (keccak256 del runtime) |
|---|---|---|
| SafeL2 singleton | `0x29fcB43b46531BcA003ddC8FCB67FFE91900C762` | `0xb1f926978a0f44a2c0ec8fe822418ae969bd8c3f18d61e5103100339894f81ff` |
| SafeProxyFactory | `0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67` | `0x50c3cdc4074750a7a974204a716c999edd37482f907608d960b2b025ee0b3317` |
| CompatibilityFallbackHandler | `0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99` | `0x7c6007a5d711cea8dfd5d91f5940ec29c7f200fe511eb1fc1397b367af3c42f9` |
| MultiSend | `0x38869bf66a61cF6bDB996A6aE40D5853Fd43B526` | `0x0e4f7fc66550a322d1e7688e181b75e217e662a4f3f4d6a29b22bc61217c4b77` |
| MultiSendCallOnly | `0x9641d764fc13c8B624c04430C7356C1C7C8102e2` | `0xecd5bd14a08c5d2122379900b2f272bdf107a7e92423c10dd5fe3254386c9939` |
| SignMessageLib | `0xd53cd0aB83D845Ac265BE939c57F53AD838012c9` | `0x525c754a46b79e05543a59bb61e8de3c9eee0d955a59352409cbe67ea1077528` |
| CreateCall | `0x9b35Af71d77eaf8d7e40252370304687390A1A52` | `0x2b3060c55fcb8275653e99ad511a71f67ba76934ed66a7d74d6e68b52afff889` |
| SimulateTxAccessor | `0x3d4BA2E0884aa488718476ca2FB8Efc291A46199` | `0x91f82615581fc73b190b83d72e883608b25e392f72322035df1b13d51766cf8d` |

No se despliega ningún contrato Safe: se usan los canónicos existentes. v1.5.0 **no** está desplegada en Amoy y no se usa [V: `safe-deployments`].

## 3. Verificación previa de bytecode (solo lectura, "preflight")
Antes de cualquier transacción, un script de solo lectura (a implementar: `scripts/amoy-preflight.ts`) debe, por **dos RPC distintos**:
1. `eth_chainId == 0x13882` (80002) en ambos.
2. Para cada dirección de la tabla: `keccak256(eth_getCode) == codeHash` de la tabla.
3. Comparar el resultado de ambos RPC entre sí (detecta un RPC mentiroso) y con el hash publicado por `safe-deployments`.
4. Comprobar soporte del opcode `MCOPY` (Cancun): `eth_call` con *state override* de código que use `0x5E`. Los contratos de laboratorio se compilaron con `evm_version = cancun` (OpenZeppelin 5.6.1 usa `mcopy`); si Amoy no lo soporta, el despliegue de `TestToken` fallaría [N: no verificado en Amoy; **requisito bloqueante**].
5. Leer `eth_gasPrice` y `eth_feeHistory` para fijar el precio de gas real [N].
Cualquier discrepancia aborta la ejecución.

## 4. Direcciones de laboratorio
| Rol | Origen | Notas |
|---|---|---|
| Deployer / ejecutor | clave de testnet **nueva y exclusiva**, creada para este fin | Paga el gas. No es propietario del Safe. Nunca una clave que haya tocado Mainnet ni fondos reales |
| 5 propietarios del Safe | 5 claves nuevas generadas con `ethers.Wallet.createRandom()` | Firman fuera de cadena: **no necesitan fondos** (el ejecutor paga) |
| Safe 3/5 | `createProxyWithNonce` en la factory canónica, `saltNonce` fijo y registrado | Dirección predicha antes de desplegar y comparada tras |
| `TestToken` (LABX), `TestBatch` | desplegados por el deployer | Sin valor; nombre/símbolo distintos de USDT0 [V] |

**Bloqueante de implementación [B]:** hoy los propietarios son efímeros en memoria. Para operar un Safe en Amoy entre procesos hay que persistirlos **cifrados** (keystore JSON v3, passphrase pedida en tiempo de ejecución, carpeta `.lab-keys/` ya ignorada por git) y registrar solo direcciones en `evidence/`. Esto **no está implementado**. `scripts/lib/runtime.ts` hoy lee `LAB_FUNDER_PRIVATE_KEY` en claro desde `.env`; debe sustituirse por keystore cifrado o, como mínimo, revisarse (sección 11).

## 5. Costes de gas estimados
Gas **medido por ejecución** en anvil local con el mismo bytecode (`evidence/reports/gas-measured-local.json`) [V]. El precio de gas de Amoy **no se ha medido** [N]; se presentan escenarios.

| Operación | Gas medido |
|---|---|
| Deploy SafeProxy (`createProxyWithNonce`) | 352 824 |
| Deploy `TestToken` | 962 210 |
| Deploy `TestBatch` | 495 191 |
| `mint` de LABX al Safe | 68 468 |
| `execTransaction` ERC-20 transfer, 3 firmas | 123 395 |
| `execTransaction` batch MultiSendCallOnly (3 transfers) | 150 881 |
| `execTransaction` addOwnerWithThreshold | 109 092 |
| `execTransaction` changeThreshold | 77 552 |
| **Total del flujo mínimo** | **≈ 2 339 613** |

| Precio de gas (supuesto) | Coste total flujo mínimo |
|---|---|
| 30 gwei | ≈ 0,070 POL |
| 50 gwei | ≈ 0,117 POL |
| 100 gwei | ≈ 0,234 POL |

Las pruebas negativas fallan en `estimateGas`/`eth_call` y no consumen gas. Contingencia recomendada: ×4 sobre el escenario de 100 gwei por reintentos y pruebas adicionales ⇒ **financiar el deployer con ≈ 1 POL de testnet** como máximo. [I]

## 6. Requisitos de financiación de testnet
- POL de testnet solo para el deployer, obtenido de un faucet público de Amoy (disponibilidad, límites y requisitos de cuenta por verificar) [N]. Los propietarios no necesitan fondos.
- Prohibido: comprar, transferir o puentear tokens con valor. Prohibido financiar desde una dirección usada en Mainnet.
- Registrar la transacción de financiación en `evidence/transactions/`.

## 6b. Ensayo previo sin gas real (recomendado, sin transacciones en Amoy)
`anvil --fork-url <RPC Amoy> --chain-id 80002` ejecuta localmente todo el procedimiento contra el estado real de los Safe canónicos de Amoy sin enviar nada a la red (solo lecturas). La guarda admite 80002 con URL local. Requiere adaptar `fundLocal` (hoy solo 31337) para usar `anvil_setBalance` en el fork [N: no implementado ni probado]. Es el paso 0 del procedimiento.

## 7. Riesgos de RPC
| Riesgo | Mitigación |
|---|---|
| RPC que miente sobre `eth_chainId` | Guarda en vivo; lectura cruzada con 2º RPC; las transacciones se firman con el chainId configurado (EIP-155) y por tanto no son válidas en otra cadena [V para firma ethers: test G-F] |
| RPC que miente sobre estado (saldos, nonce, código) en una cadena permitida | Preflight con 2 RPC; verificar recibos y logs en el explorador; la guarda **no** puede detectar esto [E] |
| Cambio de cadena a mitad de ejecución | Guarda re-verifica antes de cada envío; probado con proxy que cambia a 0x89, nada llega al nodo [V: G-A] |
| Rate limits / indisponibilidad | Reintentos acotados; abortar sin reenviar a ciegas (riesgo de nonce duplicado); TEST-015a cubre el comportamiento local [V] |
| Reorganizaciones | Esperar N confirmaciones (propuesto 20) antes de dar un paso por válido [I] |
| Nonce `pending` desfasado | Ya observado en anvil; en Amoy leer nonce `latest` y serializar envíos [I] |
| Fuga de clave de API en URL/logs/evidencia | URL con credenciales rechazadas; las URL se reducen a host antes de guardar evidencia [V: G-E, E-B] |
| Privacidad (IP, direcciones visibles en RPC público) | Aceptado para testnet; no usar RPC privado de producción |

## 8. Procedimiento de despliegue (cuando esté aprobado)
Cada paso termina con una comprobación; cualquier fallo detiene la ejecución.
0. Ensayo con fork (6b) y revisión de resultados.
1. Preflight de solo lectura (sección 3). Detener si algo difiere.
2. Revisar `.env` con el revisor: `LAB_CHAIN_ID=80002`, URL sin credenciales, clave de deployer de testnet exclusiva; confirmar que **no** existe ninguna clave de producción en la máquina/sesión.
3. Verificar el saldo del deployer (≥ coste estimado ×4) y su historial vacío en Mainnet [E].
4. Generar los 5 propietarios y guardar el keystore cifrado (sección 4). Registrar direcciones.
5. Predecir la dirección del Safe; desplegar con `createProxyWithNonce`; comparar con la predicha.
6. Desplegar `TestToken` y `TestBatch`; registrar direcciones y `codeHash` frente a `out/*.json` (`deployedBytecode`).
7. `mint` de LABX al Safe.
8. Ejecutar un subconjunto acotado de CUS-002 en Amoy: TEST-003 a TEST-006, TEST-008, TEST-009 (addOwner/changeThreshold con restauración), con evidencia marcada `network: Polygon Amoy, chain_id: 80002`.
9. Pruebas negativas (2 firmas, no-owner, datos alterados, nonce erróneo): solo `estimateGas`/`eth_call`, sin enviar.
No se ejecutan en Amoy: DELEGATECALL a `DelegateWriter`, módulos y guards (TEST-010, TEST-012) salvo decisión expresa, por el riesgo de dejar el Safe inutilizable.

## 9. Verificación posterior
1. Safe: `VERSION == 1.4.1`, `getOwners()` == los 5 registrados, `getThreshold() == 3`, `nonce()` esperado, `getModulesPaginated` vacío, guard == 0, fallback handler == el canónico [N].
2. Slot 0 del proxy == singleton canónico; `domainSeparator()` coincide con el calculado localmente con chainId 80002 [N].
3. `codeHash` del proxy desplegado coincide con el de un proxy canónico y los de LABX/Batch con los artefactos locales [N].
4. Recibos verificados en **dos** RPC y en el explorador (estado, logs `SafeMultiSigTransaction`, gas usado vs estimado).
5. Generar informe: `npm run evidence:report` y regenerar `docs/TEST_TRACEABILITY_MATRIX.md`; registros con commit de git y `git_dirty` falso [V para el mecanismo].
6. Ejecutar `scripts/audit.ts` y el escáner de evidencias; revisar que ningún informe contenga claves, frases ni URL con clave.

## 10. Criterios de aborto
Chain ID distinto de 80002 en cualquiera de los RPC · hash de código distinto · discrepancia entre RPC · gas > 3× lo estimado · saldo del deployer inesperado · cualquier mensaje de la guarda · cualquier dirección o clave que no sea de laboratorio · cualquier transacción no iniciada por el procedimiento.

## 11. Aprobaciones necesarias antes de ejecutar
- [ ] Revisión de este plan y de los hallazgos de `docs/PHASE_2_AUDIT_REPORT.md`.
- [ ] Decisión sobre gestión de claves de testnet (keystore cifrado) e implementación revisada.
- [ ] Clave de deployer de testnet **nueva**, exclusiva, revisada por el responsable; confirmación escrita de que no es de producción.
- [ ] Financiación de testnet aprobada y limitada (≈ 1 POL).
- [ ] RPC primario y secundario elegidos y probados.
- [ ] Resultado del ensayo con fork y del preflight revisados.
- [ ] Confirmación de soporte `MCOPY` en Amoy (o recompilar con `evm_version = paris` y OpenZeppelin compatible).
Esto no es una aprobación de hardware, custodia, gobernanza, financiación ni autorización legal.

## 12. Fuera de alcance
Polygon Mainnet, fondos o tokens con valor, USDT0 real, contratos o wallets de producción de CryptLotto, claves o semillas de producción, hardware wallets reales.
