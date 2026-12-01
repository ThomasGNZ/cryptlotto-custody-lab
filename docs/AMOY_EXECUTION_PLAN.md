# Plan de ejecución en Polygon Amoy (NO EJECUTADO)

**Estado (Fase 3): plan actualizado. No se ha desplegado nada ni enviado ninguna transacción a Amoy.** Las únicas interacciones con Amoy son lecturas (`eth_chainId`, `eth_blockNumber`, `eth_getBlockByNumber`, `eth_getCode`, `eth_call`, `eth_gasPrice`) hechas por el *preflight* de solo lectura, que ya se ejecutó cuatro veces (sección 3). **La ejecución real requiere tu aprobación explícita (sección 11).**

Clasificación: **[V]** verificado mediante ejecución · **[E]** revisado estáticamente · **[I]** inferido · **[N]** no probado · **[B]** bloqueado · **[OP]** acción del operador (no la puede hacer el laboratorio).

## 1. Red
| Campo | Valor |
|---|---|
| Chain ID | 80002 (Polygon Amoy) |
| RPC primario | `https://polygon-amoy-bor-rpc.publicnode.com` [V: chain 80002, preflight GO ×3] |
| RPC secundario (independiente) | `https://polygon-amoy.drpc.org` [V: GO; plan gratuito con 408 intermitentes, ver 3.2] o `https://polygon-amoy.gateway.tenderly.co` [V: GO] |
| Otros públicos que respondieron 80002 | `https://api.zan.top/polygon-amoy` [V: solo `eth_chainId`]; `rpc.ankr.com` y `blockpi` exigen clave de API; `blastapi` cerrado; `omniatech` 521 |
| RPC "oficial" `rpc-amoy.polygon.technology` | [V] sigue **sin responder** desde este entorno (2026-11-30); no se usa |
| Explorador | https://amoy.polygonscan.com [N: no verificado] |
| Gas nativo | POL de testnet, sin valor [I] |
| Guarda | `LAB_CHAIN_ID=80002`; chain id verificado en vivo al conectar y antes de cada envío; URL con credenciales o de aspecto productivo rechazada [V] |

## 2. Contratos Safe oficiales (v1.4.1, SafeL2)
Direcciones canónicas de `@safe-global/safe-deployments` 1.37.67 para la red 80002. **Verificado el 2026-11-30 por el preflight en dos proveedores independientes: los 8 hashes de código coinciden entre ambos, con el fixture y con los hashes publicados por el paquete [V].**

| Contrato | Dirección | codeHash |
|---|---|---|
| SafeL2 singleton | `0x29fcB43b46531BcA003ddC8FCB67FFE91900C762` | `0xb1f926978a0f44a2c0ec8fe822418ae969bd8c3f18d61e5103100339894f81ff` |
| SafeProxyFactory | `0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67` | `0x50c3cdc4074750a7a974204a716c999edd37482f907608d960b2b025ee0b3317` |
| CompatibilityFallbackHandler | `0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99` | `0x7c6007a5d711cea8dfd5d91f5940ec29c7f200fe511eb1fc1397b367af3c42f9` |
| MultiSend | `0x38869bf66a61cF6bDB996A6aE40D5853Fd43B526` | `0x0e4f7fc66550a322d1e7688e181b75e217e662a4f3f4d6a29b22bc61217c4b77` |
| MultiSendCallOnly | `0x9641d764fc13c8B624c04430C7356C1C7C8102e2` | `0xecd5bd14a08c5d2122379900b2f272bdf107a7e92423c10dd5fe3254386c9939` |
| SignMessageLib | `0xd53cd0aB83D845Ac265BE939c57F53AD838012c9` | `0x525c754a46b79e05543a59bb61e8de3c9eee0d955a59352409cbe67ea1077528` |
| CreateCall | `0x9b35Af71d77eaf8d7e40252370304687390A1A52` | `0x2b3060c55fcb8275653e99ad511a71f67ba76934ed66a7d74d6e68b52afff889` |
| SimulateTxAccessor | `0x3d4BA2E0884aa488718476ca2FB8Efc291A46199` | `0x91f82615581fc73b190b83d72e883608b25e392f72322035df1b13d51766cf8d` |

No se despliega ningún contrato Safe. v1.5.0 no existe en Amoy y no se usa.

## 3. Preflight de solo lectura (implementado) [V]
`npm run preflight:amoy` (`src/preflight/amoy.ts`, `scripts/amoy-preflight.ts`). Variables: `AMOY_RPC_PRIMARY`, `AMOY_RPC_SECONDARY`; opcional `LAB_DEPLOYER_ADDRESS` y `LAB_MIN_DEPLOYER_BALANCE_WEI`. Escribe `evidence/reports/amoy-preflight-<UTC>.json` (solo hosts, nunca URL completas) y sale con código 0 (GO) o 1 (NO-GO).

| Check | Qué verifica |
|---|---|
| C01 | dos endpoints distintos y de operadores distintos (mismo dominio registrable ⇒ FAIL) |
| C02/C03 | alcanzables y `eth_chainId == 80002` (vía la guarda: URL productiva/credenciales ⇒ FAIL) |
| C04 | números de bloque dentro de ±20 |
| C05 | **mismo hash de bloque** (y parentHash) a tip−12 en ambos: detecta historias distintas |
| C06 | tip no obsoleto frente al reloj local (≤300 s) |
| C07 | **MCOPY (EIP-5656, Cancun) se ejecuta en ambos** (`eth_call` de init code sin `to`) |
| C08 | los 8 contratos Safe: hash idéntico en ambos = fixture = `safe-deployments` |
| C09 | mercado de comisiones: `baseFeePerGas` presente, `gasPrice` en (0, 1000 gwei] |
| C10 | **`eth_feeHistory`** sobre una ventana fija de 4 bloques confirmados: forma válida, `baseFee` en (0, 1000 gwei], `gasUsedRatio` en [0,1] e **idéntica en ambos proveedores** |
| C11 (opcional) | deployer: nonce idéntico en ambos y saldo mínimo |

Garantías: solo se pueden invocar 9 métodos de lectura (lista cerrada; cualquier otro lanza error); timeout por llamada y por conexión; reintentos acotados (3) **solo** para errores transitorios (408/429/5xx/timeout/reset), nunca para discrepancias; cualquier error ⇒ check FAIL ⇒ NO-GO. Probado con 20 tests contra anvils locales con chain 80002 (GO, mismo endpoint, mismo operador, cadena distinta, inalcanzable, sin respuesta, historias distintas, bloques divergentes, sin MCOPY con `--hardfork shanghai`, código Safe distinto o ausente, proveedor que miente 0x89, URL productiva/credenciales, tip obsoleto, gas excesivo, 408/429/503 recuperables, 400 sin reintento, financiación del deployer, y que la cabeza de la cadena no avanza) [V].

### 3.1 Resultados reales contra Amoy (solo lectura)
| Fecha UTC | Par de proveedores | Veredicto | Notas |
|---|---|---|---|
| 19:37:37 | publicnode + drpc | **NO-GO** | C06 y C09 fallaron por `408 Request Timeout` del plan gratuito de drpc (el resto PASS). El preflight falló en seguro. |
| 19:38:58 | publicnode + drpc | **GO** | tras añadir reintentos acotados; 9/9 PASS |
| 19:52:07 | publicnode + tenderly | **GO** | 9/9 PASS |
| 2026-12-01 17:23:47 | publicnode + tenderly | **GO** | **10/10** PASS (incluye fee history idéntico: baseFee 30,0 gwei en los 4 bloques; `gasPrice` ≈ 79,9 gwei) |
Hallazgos reales: **MCOPY funciona en Amoy** (bloqueante de la Fase 2 resuelto [V]); los 8 contratos Safe tienen el código esperado [V]; `gasPrice` ≈ **81,5 gwei** y `baseFee` ≈ 30 gwei [V, volátil]; hashes de bloque idénticos entre operadores distintos [V].

### 3.2 Riesgos del preflight
Es una fotografía de un instante; GO **no** autoriza nada. Los RPC gratuitos limitan peticiones; dos operadores de verdad independientes es lo recomendable (publicnode + tenderly). Preflight debe repetirse inmediatamente antes de ejecutar.

## 4. Claves y direcciones de laboratorio (implementado) [V]
Arquitectura y límites en `docs/SECURITY.md`. Resumen:
- `npm run keygen -- --network 80002` genera **1 deployer + 5 propietarios nuevos** (`Wallet.createRandom`), cada uno en un keystore JSON v3 cifrado con scrypt N=2^17, en `.lab-keys/80002/` (ignorado por git; creación exclusiva: nunca sobrescribe). Imprime **solo direcciones**.
- Passphrase **pedida en tiempo de ejecución** con prompt oculto (doble entrada al crear; ≥16 caracteres, 3+ clases, sin placeholders). Sin terminal (CI) se admite la variable de entorno `LAB_KEYSTORE_PASSPHRASE`, que se **borra** al leerla. Un `.env` que la defina es **rechazado**. Nunca se escribe en archivos, logs ni evidencias.
- **Persistencia y recuperación de los 5 propietarios** (`npm run owners:recovery`): tras reiniciar recupera las 5 claves, las compara con el manifiesto y con los owners del Safe y firma con las 10 combinaciones 3-de-5 (off-chain y `checkNSignatures`; **solo lecturas**). PASS solo si todo coincide; incompleto = NOT TESTED; error = FAIL. Probado con procesos separados [V].
- Cada archivo lleva un marcador `testnet-only` (red, rol, índice); claves importadas, de otra red, o con KDF débil se **rechazan**.
- El deployer debe ser **reconocido por el operador**: `LAB_DEPLOYER_ADDRESS_ACK` = la dirección que financió; se comprueba contra el manifiesto público **antes** de usar la passphrase.
- Cualquier variable de entorno con clave/mnemónico (`PRIVATE_KEY`, `*_PRIVATE_KEY`, `MNEMONIC`…) o de aspecto productivo (`PROD`/`MAINNET` + `KEY`/`RPC`…) **aborta** la ejecución.
- Las 10 claves públicas de Anvil/Hardhat (y claves triviales o con patrón) se rechazan.
- Las claves de testnet **no** son de hardware: es validación criptográfica de laboratorio.

## 5. Costes de gas
Gas medido por ejecución local (`evidence/reports/gas-measured-local.json`, mismo bytecode) [V]; precio real de Amoy leído por el preflight: **≈ 81,5 gwei** [V, volátil].

| Operación | Gas |
|---|---|
| Deploy SafeProxy | 352 824 |
| Deploy `TestToken` | 962 210 |
| Deploy `TestBatch` | 495 191 |
| `mint` LABX | 68 468 |
| Safe `execTransaction` ERC-20 transfer (3 firmas) | 123 395 |
| Safe batch MultiSendCallOnly (3 transfers) | 150 881 |
| Safe addOwnerWithThreshold | 109 092 |
| Safe changeThreshold | 77 552 |
| **Total flujo mínimo** | **2 339 613** |

| Precio de gas | Coste del flujo mínimo |
|---|---|
| 30 gwei | ≈ 0,070 POL |
| **81,5 gwei (medido hoy)** | **≈ 0,191 POL** |
| 100 gwei | ≈ 0,234 POL |
| 200 gwei (pico supuesto) | ≈ 0,468 POL |
Con margen ×4 sobre el precio medido (≈ 0,76 POL) ⇒ **financiar el deployer con ≈ 1 POL de testnet** [I]. Los propietarios no necesitan fondos (firman fuera de cadena).

## 6. Financiación de testnet [OP]
Solo el deployer, desde un faucet público de Amoy (disponibilidad y límites por verificar [N]). Prohibido comprar/transferir/puentear tokens con valor y financiar desde una dirección usada en Mainnet. Registrar la transacción de financiación (hash) fuera del código. `LAB_MIN_DEPLOYER_BALANCE_WEI` en el preflight comprueba el saldo.

## 6b. Ensayo previo sin gas real (recomendado)
`anvil --fork-url <RPC Amoy> --chain-id 80002` permite ejecutar el procedimiento contra el estado real de Amoy sin enviar nada (solo lecturas). La guarda admite 80002 con URL local. **Pendiente [N]:** `fundLocal` solo funciona en 31337, así que hace falta un asistente de financiación del fork; no está implementado.

## 7. Riesgos de RPC
| Riesgo | Mitigación |
|---|---|
| RPC que miente sobre `eth_chainId` | guarda en vivo + preflight con 2 proveedores [V] |
| RPC que miente sobre estado en cadena permitida | C05 (hash de bloque), C08 (código), nonce/saldo cruzados; **no** detectable si ambos mienten igual [I] |
| Cambio de cadena a mitad de ejecución | la guarda re-verifica antes de cada envío; probado [V] |
| Límites de tasa / 408 | reintentos acotados solo en preflight; en ejecución real no reenviar a ciegas (riesgo de nonce duplicado) [E] |
| Reorganizaciones | esperar ≥ 20 confirmaciones antes de dar un paso por válido [I] |
| `pending` nonce desfasado | en Amoy leer nonce `latest` y serializar envíos [I, visto solo en anvil] |
| Clave de API en URL/logs/evidencia | URL con credenciales rechazadas; evidencias y logs reducen URL a host [V] |
| Privacidad en RPC públicos | aceptado en testnet |

## 8. Procedimiento (cuando esté aprobado)
Cada paso termina con una comprobación; cualquier fallo detiene la ejecución.
0. [OP] Revisar este plan y el informe de Fase 3; aprobar por escrito.
1. [OP] En un PowerShell **limpio** (sin `PRIVATE_KEY` etc. en el entorno): `npm run keygen -- --network 80002` (el programa pide la passphrase, oculta y dos veces). Anotar la dirección del deployer.
2. [OP] Financiar **solo** esa dirección con ≈ 1 POL de testnet. `$env:LAB_DEPLOYER_ADDRESS_ACK = "<dirección del deployer>"`.
3. `npm run preflight:amoy` inmediatamente antes (con `LAB_DEPLOYER_ADDRESS` y `LAB_MIN_DEPLOYER_BALANCE_WEI=300000000000000000`). Debe dar **GO**.
4. En PowerShell: `$env:LAB_CHAIN_ID = "80002"`, `$env:LAB_RPC_URL = "<primario>"` y `npx tsx scripts/create-test-safe.ts`: predice la dirección, despliega el Safe 3/5 con los 5 propietarios del keystore y compara con la predicha.
4b. `$env:LAB_SAFE_ADDRESS = "<Safe creado>"` y `npm run owners:recovery` (pide la passphrase): debe dar **PASS** (5 owners recuperados = manifiesto = owners on-chain; 10/10 subconjuntos 3-de-5). Solo lecturas; **no** usar `--execute` en Amoy (el script lo rechaza con un RPC no local).
5. `scripts/deploy-test-contracts.ts` (LABX y TestBatch); registrar `codeHash` frente a `out/*.json`.
6. Ejecutar un subconjunto acotado de CUS-002 en Amoy: TEST-003 a TEST-006, TEST-008 y TEST-009 con restauración. **[N/B] El arnés de pruebas con evidencia `network: Polygon Amoy` aún no existe** (hoy los tests CUS-002 corren sobre anvil local); hay que implementarlo antes de este paso.
7. Negativas solo con `estimateGas`/`eth_call`. No ejecutar en Amoy: DELEGATECALL a `DelegateWriter`, módulos y guards.

## 9. Verificación posterior
Safe: `VERSION==1.4.1`, owners = 5 registrados, threshold 3, nonce esperado, sin módulos ni guard, fallback handler canónico; slot 0 = singleton canónico; `domainSeparator` con chainId 80002; recibos en 2 RPC y en el explorador; `codeHash` de LABX/Batch = artefactos locales; `npm run evidence:report`, matriz y `scripts/audit.ts`; ningún informe con claves, passphrase ni URL completa [N: todo pendiente de ejecución].

## 10. Criterios de aborto
Chain ID ≠ 80002 · hash de código distinto · discrepancia entre proveedores · preflight NO-GO · gas > 3× lo estimado · saldo inesperado · cualquier mensaje de la guarda o de la política de claves · dirección o clave que no sea del keystore de laboratorio · transacción no iniciada por el procedimiento.

## 11. Aprobaciones y estado de requisitos
- [ ] Revisión de `PHASE_3_SECURITY_HARDENING_REPORT.md` (segunda pasada incluida) y aprobación explícita de la siguiente fase **[OP]**
- [x] Soporte MCOPY en Amoy verificado (preflight C07, 4 ejecuciones) [V]
- [x] Persistencia cifrada de claves de laboratorio implementada y probada [V]
- [x] Validaciones fail-closed del deployer implementadas y probadas [V]
- [x] Preflight con dos proveedores (incl. `eth_feeHistory`) implementado y probado con 23 tests; GO real ×3 (el último 10/10) [V]
- [x] Passphrase por prompt en tiempo de ejecución, entorno borrado tras leerla, corrupción de keystore probada [V]
- [x] Recuperación de los 5 owners entre procesos y 3-de-5 tras reiniciar, con veredicto honesto [V]
- [ ] Probar el prompt de passphrase en una terminal real de Windows **[OP, manual; NOT TESTED]**
- [ ] Generar el keystore y financiar el deployer con ≈ 1 POL de testnet **[OP]**
- [ ] Decidir el par de RPC (recomendado publicnode + tenderly) **[OP]**
- [ ] Implementar el arnés de ejecución con evidencia en Amoy (paso 6) y el asistente de ensayo con fork **[B]**
Esto no es una aprobación de hardware, custodia, gobernanza, financiación ni autorización legal.

## 12. Fuera de alcance
Polygon Mainnet; fondos o tokens con valor; USDT0 real; contratos o wallets de producción de CryptLotto; claves o semillas de producción; hardware wallets reales.
