# Diseño del arnés de ejecución en Polygon Amoy (SOLO DISEÑO, sin envío de transacciones)

**Estado: diseño para revisión. No se ha implementado ningún código de envío, no se ha enviado nada a Amoy y no se enviará hasta que apruebes expresamente este diseño y la fase siguiente.** Lo único ejecutado en relación con este documento son lecturas (preflight y una comprobación de viabilidad del fork, sección 12).

Clasificación: **PASS / FAIL / BLOCKED / NOT TESTED**. En este documento todo lo diseñado está **NOT TESTED** (no existe aún); lo ya verificado se cita con su evidencia.

## 1. Objetivo y alcance
Ejecutar en Amoy un **subconjunto acotado** de CUS-002 con claves de laboratorio, dejando evidencia verificable por terceros y abortando ante cualquier discrepancia. Subconjunto propuesto (mismos tests que ya pasan en local):

| Paso | CUS-002 | Qué se hace en Amoy | Se envía |
|---|---|---|---|
| A1 | TEST-003 | desplegar el Safe 3/5 con los 5 owners del keystore; comprobar owners/threshold/versión | 1 tx (`createProxyWithNonce`) |
| A2 | — | desplegar `TestToken` (LABX) y `TestBatch`; verificar `codeHash` contra `out/*.json` | 2 tx |
| A3 | TEST-006 | `mint` de LABX al Safe y `execTransaction` de un transfer ERC-20 con 3 firmas | 2 tx |
| A4 | TEST-008 | batch MultiSendCallOnly de 3 transfers | 1 tx |
| A5 | TEST-009 | `addOwnerWithThreshold` y **restauración** (`removeOwner`) / `changeThreshold` y restauración | 4 tx |
| A6 | TEST-004/005/007/013/014 | **solo `eth_call`/`estimateGas`** (firmas con datos alterados, otro chain id, nonce erróneo, 2 firmas…) | 0 tx |
No se ejecutan en Amoy: DELEGATECALL a `DelegateWriter`, módulos y guards (TEST-010/012: riesgo de dejar el Safe inutilizable), TEST-015/017/018 (requieren servicios, pérdida de owners o personas), nada de hardware.

## 2. Principios
1. **Denegar por defecto:** todo lo que no esté en el manifiesto de ejecución se rechaza.
2. **El manifiesto es el contrato:** un JSON versionado con la lista exacta de pasos, destinos, operaciones, límites de gas y de fondos. Su SHA-256 lo **aprueba el operador por escrito** antes de cualquier envío; cambiar un byte invalida la aprobación.
3. **Verificar antes y después de cada paso**, con dos proveedores RPC independientes.
4. **Sin reintentos automáticos de envío.** Un error ⇒ ABORTADO. Reenviar es decisión humana.
5. **Dry-run por defecto**: sin `--broadcast` y sin la aprobación, el arnés solo simula y escribe el plan.
6. **Todo lo que pase por la guarda de red existente** (`GuardedProvider`, chain 80002, URL sin credenciales) y por `labRuntime` (claves cifradas, entorno limpio, deployer reconocido).

## 3. Componentes
| Componente | Responsabilidad | Reutiliza |
|---|---|---|
| `execution-manifest.json` | plan aprobado (sección 4) | — |
| `plan-validator` | valida el manifiesto contra las listas y límites **sin red**; produce `planHash` | decodificador + política (`txPolicy`) en perfil `amoy-lab` |
| `preflight` | GO/NO-GO de entorno (existente, 10 checks + deployer) y comprobaciones extra de la sección 7 | `src/preflight/amoy.ts` |
| `simulator` | simula cada tx en **dos** RPC (`eth_call`/`estimateGas`) antes de firmar | `eth_call` |
| `executor` (futuro) | firma y envía **una tx cada vez** tras comprobar la guarda por tx (sección 6) | `labRuntime`, protocol-kit |
| `verifier` | verificación posterior de estado, recibos y código (sección 8) | `ownerRecovery`, hashes de código |
| `journal` | registro append-only con cadena de hashes (sección 9) | `recorder`, `redactSecrets` |
| `abort-controller` | convierte cualquier condición de aborto en estado terminal (sección 10) | — |

## 4. Manifiesto de ejecución (esquema)
```jsonc
{
  "version": 1,
  "network": { "name": "Polygon Amoy", "chainId": 80002, "rpc": ["<primario>", "<secundario>"] },
  "git": { "commit": "<40 hex>", "mustBeClean": true },
  "keys": { "keystoreDir": ".lab-keys/80002", "deployer": "0x…", "owners": ["0x…","0x…","0x…","0x…","0x…"] },
  "limits": { /* sección 5 y 6 */ },
  "allowlist": { "contracts": [ /* sección 5.1 */ ], "operations": [ /* sección 5.2 */ ] },
  "steps": [
    { "id": "A1", "kind": "deploy-safe", "saltNonce": "<fijo>", "expect": { "predictedSafe": "0x…" } },
    { "id": "A3", "kind": "safe-exec", "to": "TestToken", "decoded": { "fn": "transfer", "to": "0x…", "amount": "5000000" }, "signers": [0,1,2] }
  ],
  "approval": { "planSha256": "<hash>", "approvedBy": "<operador>", "approvedAt": "<UTC>" }
}
```
El arnés **no envía** si `approval.planSha256` ≠ hash del manifiesto calculado en ese momento, si falta `approvedBy` o si la aprobación tiene más de 24 h.

## 5. Listas blancas
### 5.1 Contratos permitidos (por dirección **y** `codeHash`)
| Grupo | Direcciones | Verificación |
|---|---|---|
| Safe v1.4.1 canónicos | los 8 de `fixtures/safe-v1.4.1-amoy.json` (SafeL2, ProxyFactory, FallbackHandler, MultiSend, MultiSendCallOnly, SignMessageLib, CreateCall, SimulateTxAccessor) | `codeHash` = fixture = `safe-deployments` = ambos RPC (ya en preflight C08) |
| Safe del laboratorio | dirección **predicha** antes de desplegar; tras desplegar, el proxy debe tener el `codeHash` de un proxy canónico y `slot0` = singleton canónico | comparar predicha vs real |
| `TestToken`, `TestBatch` | direcciones obtenidas del propio despliegue | `codeHash` = `deployedBytecode` de `out/*.json` |
| Cuentas | deployer, 5 owners, destinatarios de laboratorio listados | del keystore/manifiesto |
Cualquier `to` fuera de esta lista ⇒ **ABORT**. Las direcciones de producción de CryptLotto, USDT0 y cualquier contrato real **no** pueden aparecer (comprobación contra una lista de denegación vacía por defecto y revisión manual del manifiesto).

### 5.2 Operaciones permitidas (por destino y selector)
| Destino | Operaciones | Restricción |
|---|---|---|
| ProxyFactory | `createProxyWithNonce` | una vez, con `saltNonce` del manifiesto; singleton = SafeL2 canónico; owners = los 5; threshold = 3; fallback handler = canónico |
| Safe (`execTransaction`) | transfer ERC-20, batch MultiSendCallOnly, `addOwnerWithThreshold`+restauración, `removeOwner`, `changeThreshold`+restauración | decodificadas con `decodeSafeTx` y aceptadas por la política `amoy-lab`: **sin** DELEGATECALL salvo MultiSendCallOnly, **sin** módulos/guards/fallback, **sin** approve/permit, **sin** valor nativo, importe ≤ tope, destinatarios de la lista |
| `TestToken` | `mint` (solo al Safe), `transfer` | tope de unidades acuñadas |
| `TestBatch` | solo si el manifiesto lo pide | — |
Todo selector no listado ⇒ **ABORT** (la política `no-unknown-call` ya lo hace en el decodificador).

## 6. Límites
### 6.1 Gas y comisiones (por transacción y total)
| Operación | Gas medido (local) | Tope duro (×1,5) |
|---|---|---|
| createProxyWithNonce | 352 824 | 530 000 |
| deploy TestToken | 962 210 | 1 450 000 |
| deploy TestBatch | 495 191 | 745 000 |
| mint | 68 468 | 105 000 |
| Safe exec transfer (3 firmas) | 123 395 | 185 000 |
| Safe exec batch (3 transfers) | 150 881 | 227 000 |
| Safe addOwner / changeThreshold | 109 092 / 77 552 | 165 000 / 117 000 |
- `gasLimit` = `min(estimación en ambos RPC × 1,2, tope duro)`; si la estimación supera el tope ⇒ ABORT; si las dos estimaciones difieren más de un 20 % ⇒ ABORT.
- `maxFeePerGas` ≤ `min(2 × gasPrice observado en el preflight, 200 gwei)`; `maxPriorityFeePerGas` ≤ 1,5 × (`gasPrice` − `baseFee`) observados. Fuera de rango ⇒ ABORT (no se "espera a que baje" automáticamente).
- **Gas total del plan** ≤ 3 000 000 (el plan mínimo mide 2 339 613) y **coste total** ≤ 0,6 POL.

### 6.2 Fondos
| Límite | Valor propuesto | Efecto |
|---|---|---|
| Saldo del deployer al empezar | entre 0,3 y **1,5 POL** | por debajo ⇒ NO-GO; **por encima ⇒ ABORT** (impide usar una clave con fondos inesperados) |
| Gasto máximo de la ejecución | 0,6 POL | superarlo ⇒ ABORT |
| Valor nativo enviado en cualquier tx | **0** | cualquier `value > 0` ⇒ ABORT |
| LABX acuñado | ≤ 1 000 000 000 unidades (sin valor) | más ⇒ ABORT |
| Saldo del deployer tras cada paso | ≥ gasto previsto restante × 1,2 | si no ⇒ ABORT |
| Propietarios | saldo 0 esperado (firman fuera de cadena) | un saldo ≠ 0 inesperado ⇒ ABORT |

## 7. Verificación previa (todas deben ser PASS)
1. `npm run preflight:amoy` = **GO** hace < 5 min (2 proveedores, MCOPY, hashes Safe, fee history) y se repite justo antes de cada paso que envía.
2. `npm run owners:recovery` (solo lectura) = PASS cuando ya existe el Safe; antes de crearlo, la recuperación de claves del keystore.
3. `git status` limpio y commit = el del manifiesto; resultados de pruebas locales del mismo commit (`vitest-results.json`, `forge test`) **PASS** y recientes.
4. Entorno limpio (sin claves/producción), `.env` sin secretos, directorio de claves ignorado por git, deployer reconocido (`LAB_DEPLOYER_ADDRESS_ACK`).
5. Nonce del deployer = el esperado (0 al empezar o el registrado en el diario); saldo dentro de la banda.
6. Sin módulos, sin guard y fallback handler canónico en el Safe (cuando existe).
7. Hash del manifiesto aprobado.
8. Reloj local dentro de 300 s de los bloques de ambos RPC.

## 8. Verificación posterior (por paso y final)
| Qué | Cómo | Si falla |
|---|---|---|
| Recibo | `status=1`, mismo `blockHash`, `gasUsed` y logs en **ambos** RPC; ≥ 20 confirmaciones | ABORT |
| Gas | `gasUsed` ≤ tope y dentro del ±20 % de lo estimado | ABORT |
| Estado Safe | `VERSION=1.4.1`, owners = 5 registrados, threshold = 3 **exacto**, nonce = esperado, módulos vacíos, guard = 0, fallback canónico, `slot0` = singleton, `domainSeparator` con chainId 80002 | ABORT |
| Código | `codeHash` de proxy/LABX/Batch = esperado en ambos RPC | ABORT |
| Saldos | deployer = previo − gas·precio efectivo (± redondeo); LABX del Safe y destinatarios = esperados; owners = 0 | ABORT |
| Restauración | tras A5 owners/threshold iguales a los iniciales | ABORT |
| Recuperación | `owners:recovery` = PASS (10 combinaciones 3-de-5, threshold y nonce) | ABORT |
| Explorador | contraste **manual** de cada tx (hash, bloque, from/to, gas) | registrar discrepancia |

## 9. Evidencias verificables
- **Diario append-only** `evidence/amoy-run-<id>/journal.jsonl`: cada línea = `{seq, ts, step, event, data, prevHash, hash}` con `hash = sha256(prevHash ‖ contenido)`. Eventos: plan aprobado, preflight, simulación (2 RPC), tx **sin firmar** (campos), hash de tx firmada, broadcast, recibos (2 RPC), verificación, aborto.
- **Solo datos públicos**: direcciones, hashes, bloques, gas; hosts de RPC (sin ruta); nunca claves, passphrase, firmas completas de keystore ni URL con clave (`redactSecrets` + `assertNoSecrets` ya existentes).
- **Cada registro incluye** commit de git (y `dirty=false`), hash del manifiesto, versiones de software, red y chain id, estado (PASS/FAIL/BLOCKED/NOT TESTED) y `hardware_validation:false`.
- **Verificador independiente** `scripts/verify-amoy-evidence.ts` (solo lectura): recorre el diario, recomprueba la cadena de hashes, vuelve a consultar cada tx/recibo por hash en dos RPC y confirma código y estado final. **El estado de una prueba solo es PASS si el verificador lo reproduce.**
- Un paso no ejecutado o interrumpido queda **NOT TESTED**, nunca PASS; los resultados de Amoy se guardan aparte de los locales (`network: "Polygon Amoy"`).

## 10. Condiciones de aborto (estado terminal `ABORTED`, código de salida ≠ 0)
Chain id ≠ 80002 en cualquier RPC · preflight NO-GO · discrepancia entre proveedores (bloque, hash, código, nonce, saldo, recibo) · destino u operación fuera de lista · valor nativo > 0 · gas/tarifa/estimación fuera de límites · saldo del deployer fuera de banda o gasto superado · nonce inesperado · tx no iniciada por el plan · firma o estado de Safe inesperado (owners, threshold ≠ 3, módulo/guard) · hash de manifiesto no aprobado o aprobación caducada · git sucio o commit distinto · entorno con claves/producción · mensaje de la guarda o de la política de claves · timeout de recibo (no se reenvía; revisión humana) · cualquier excepción no prevista.
**Tras abortar no hay reanudación automática**: el operador revisa el diario y decide, y una reanudación exige un manifiesto nuevo aprobado.

## 11. Pruebas del propio arnés (antes de habilitar `--broadcast`)
1. Unitarias del validador del manifiesto: cada regla de las secciones 5-7 con un caso que debe fallar.
2. Anvil local con `--chain-id 80002`: ejecución completa con envío **local**, más una prueba negativa por **cada** condición de aborto de la sección 10.
3. **Ensayo con fork de Amoy** (sección 12) con el mismo manifiesto (cambiando solo RPC).
4. Verificación de que `--broadcast` sin aprobación/hash coincidente **no** envía.
5. Revisión humana del manifiesto y del diario del ensayo.

## 12. Ensayo con fork local de Amoy
**Objetivo:** ejecutar el arnés completo contra el **estado real** de Amoy (contratos Safe canónicos incluidos) sin gastar gas y sin tocar la red.

### 12.1 Procedimiento
1. Elegir el bloque: `tip − 5` leído de un RPC (solo lectura).
2. `anvil --fork-url <RPC Amoy> --fork-block-number <bloque> --port 18901` (anvil hereda `chainId = 80002`; **no** pasar claves ni fondos reales).
3. Comprobar (solo lectura): `eth_chainId = 0x13882`, `eth_blockNumber = bloque`, `eth_getCode` de los 8 contratos Safe con el `codeHash` del fixture, probe MCOPY por `eth_call`.
4. Financiar la clave de laboratorio **solo en el fork** con `anvil_setBalance` (un asistente `fundFork` que solo funcione si el RPC es loopback, el chain id es 80002 y `anvil_nodeInfo` informa de modo fork (campo `forkConfig`, **a verificar** al implementarlo); hoy `fundLocal` solo admite 31337). Esto no es una transacción ni usa fondos reales.
5. Ejecutar el arnés en **modo fork** (`mode: "fork"`): el preflight sustituye C04/C06 por "cabeza del fork = bloque fijado" y la comparación de precio de gas se marca informativa; el envío es al **fork local**.
6. Verificar con `verify-amoy-evidence.ts --fork` y comparar el diario con el de otro ensayo (deben coincidir salvo hashes de tx/tiempos).
7. Apagar el fork y archivar el diario.

### 12.2 Criterios de aceptación del ensayo
Todos los pasos A1-A6 terminan según el manifiesto; **cada** condición de aborto probada se activa; el gas medido en el fork está dentro de ±10 % del medido en anvil limpio; el diario verifica; ninguna petición de envío llega a un RPC remoto (comprobado con un proxy registrador como en `tests/audit/helpers.ts`).

### 12.3 Viabilidad comprobada hoy (solo lectura, 2026-12-01)
| Comprobación | Resultado |
|---|---|
| `anvil --fork-url` de Amoy en el bloque 54 325 567 | **PASS**: arranca, `chainId = 0x13882` |
| código del SafeL2 singleton visible en el fork | **PASS** |
| probe MCOPY (`eth_call`) en el fork | **PASS** (`…ff`) |
| `anvil_setBalance` sobre una dirección de laboratorio | **PASS** (saldo de 1e18 wei leído de vuelta; no es una transacción) |
| Preflight (primario = fork, secundario = tenderly) | **NO-GO esperado**: C04 (24 bloques de diferencia, porque la cabeza de un fork fijado no avanza); C02/C03/C05/C07/C08/C09/C10 **PASS**. Evidencia: `evidence/reports/amoy-fork-rehearsal-preflight-2026-12-01T18-06-09Z.json` |
| Diferencias observadas | `gasPrice` del fork 32,1 gwei frente a 79,9 gwei reales (el fork recalcula): el coste estimado en fork **subestima** el real |
No se envió ninguna transacción ni al fork ni a Amoy.

### 12.4 Limitaciones del ensayo
Sin reorganizaciones ni congestión reales; el precio de gas del fork difiere; el estado puede quedar desfasado respecto a Amoy cuando se ejecute de verdad (por eso se repite el preflight real justo antes); el fork depende de un RPC público (límites de tasa); no prueba el comportamiento del mempool ni de los RPC de envío.

## 13. Decisiones que necesito de ti antes de implementar
1. ¿Aprobar el subconjunto A1-A6 y las exclusiones de la sección 1?
2. ¿Aprobar los topes (gas ×1,5, 0,6 POL, banda de saldo 0,3-1,5 POL, 24 h de caducidad de la aprobación)?
3. ¿Par de RPC definitivo (propuesta: publicnode + tenderly)?
4. ¿Quién firma la aprobación del manifiesto (operador) y dónde se guarda?
5. ¿Implemento primero solo el validador y el ensayo con fork (sin código de envío a Amoy)?
