# Informe de auditoría, Fase 2: cryptlotto-custody-lab

Fecha: 2026-11-30 · Base: commit `33c0776`; las correcciones de esta fase están en el commit `e77432a` (publicado) · Entorno: Windows 11, Node 24.19.0, Foundry 1.10.1, anvil local (31337).

> **Esto no es una auditoría externa.** Es una revisión interna independiente del código por el propio autor del laboratorio, más pruebas ejecutadas. No hay ni se afirma ninguna auditoría de terceros. No se tocó ninguna infraestructura productiva de CryptLotto. No se ejecutó nada en Polygon Amoy.

## Clasificación usada
**Verificado (V)** = demostrado ejecutando código/tests aquí · **Estático (E)** = leído y razonado, sin ejecución específica · **Inferido (I)** = deducido, no demostrado · **No probado (N)** · **Bloqueado (B)** · **Hardware (H)** = requiere dispositivo físico.

## 1. Resumen ejecutivo
- Se encontraron y **verificaron por ejecución 11 defectos** (0 críticos, 1 alto, 7 medios, 3 bajos). Para cada uno se escribió primero una prueba que demostraba el fallo (13 fallos antes de corregir: 12 reales + 1 error de mi propia sonda; ver `evidence/reports/phase-2-probe-results.txt`), después se corrigió con el cambio mínimo y se repitió: **25/25 pasan**.
- Se **descartaron por ejecución** varias vías de ataque sospechadas (evasión de la guarda con RPC cambiado, digest local ≠ on-chain, replays/nonces, duplicación de firma, maleabilidad high-s, proveniencia del bytecode): ver sección 4.
- Validación final: `forge test` 17/17, `vitest` 103/103 (17 archivos), auditoría estática 0 críticos/0 avisos. **Ningún test se modificó para forzar un resultado positivo**: los cambios de tests son pruebas nuevas, salvo `tests/helpers/anvil.ts` (ahora `LocalProvider` hereda de `GuardedProvider`, endurece la prueba) y un error de construcción en mi propia sonda S-C (sección 6).
- **Siguen sin estar hechos:** Amoy, hardware, y los tests TEST-001, 002 y 016 (texto del Documento 11 no proporcionado). 0 pruebas CUS-002 completas.

## 2. Hallazgos verificados mediante ejecución (defecto → corregido → reverificado)
| ID | Sev. | Hallazgo | Evidencia | Corrección |
|---|---|---|---|---|
| F-01 | Alta (política) | **Elusión de la política con un falso MultiSend**: un CALL a un contrato arbitrario con selector `multiSend(bytes)` se decodificaba como MultiSend benigno; con transfers permitidos dentro, `evaluatePolicy` devolvía 0 hallazgos. | `D-A` falló antes (0 hallazgos) | El decodificador solo reconoce MultiSend/MultiSendCallOnly en las direcciones canónicas; en otra dirección es `unknown`, crítico (`MULTISEND_SELECTOR_AT_UNKNOWN_TARGET`) |
| F-02 | Media | Los helpers de Safe aceptaban **cualquier proveedor** (no protegido); la guarda solo se comprobaba una vez (TOCTOU). Una transacción llegó a enviarse por un `JsonRpcProvider` plano. | `G-B` falló antes | `assertGuarded()` en `deployLabSafe`, `connectLabSafe`, `installSafeInfra`, `fundLocal`; `LocalProvider` de tests ahora es un `GuardedProvider` |
| F-03 | Media | `permit()` (concede allowance) no se marcaba en la política por defecto. | `D-B` | regla `no-permit` + marca `ALLOWANCE_GRANT_VIA_PERMIT` |
| F-04 | Media | Solo `approve(MAX_UINT)` se marcaba ilimitado; `2^255`, `MAX-1`, `2^128` pasaban como aprobaciones normales. | `D-C` | umbral ≥ 2^128 ⇒ `UNLIMITED_ALLOWANCE`, riesgo alto, regla `no-unlimited-allowance` |
| F-05 | Media | **Adaptador Ledger**: cualquier error (cable, bloqueo, timeout) con `allowBlindHash` degradaba **en silencio** a firma solo-hash; sin la opción el error real se ocultaba tras "blind signing refused". | `H-A`, `H-B` | solo se baja a hash ante error explícito de "no soportado"; los demás errores se relanzan intactos |
| F-06 | Media | **Evidencias**: una ejecución parcial (`vitest -t`) escribió `TEST-008 = PASS` con 1 de 4 casos, y los tests no ejecutados se sobrescribieron como FAIL. | ejecución manual (`phase-2-probe-results.txt`) y `E-C` | la prueba solo es PASS si se ejecutaron todos los casos registrados; si no, `NOT TESTED` con `executed_cases/registered_cases` |
| F-07 | Media | Los registros no indicaban **qué código** los produjo; registros viejos podían mezclarse en el resumen. | `E-A` | `git_commit` y `git_dirty` en cada registro |
| F-08 | Media | Mensajes de error con **URL con clave de API** (p. ej. `…/v2/<KEY>`) podían guardarse en la evidencia. | `E-B`, `E-B2` | `redactUrls()` reduce toda URL a host antes de escribir |
| F-09 | Baja | La guarda solo trataba como "envío" 3 métodos; no `eth_sendUserOperation`, `eth_sendPrivateTransaction`, `eth_sendBundle`, `eth_sign*`, `personal_*`… | `G-C` | patrón general `isSendTypeMethod` |
| F-10 | Baja | Con `LAB_CHAIN_ID=31337` se aceptaba un RPC remoto https. | `G-D` | 31337 exige loopback |
| F-11 | Baja | Se aceptaban URL con usuario/contraseña embebidos (acaban en logs/evidencias). | `G-E` | rechazadas |

## 3. Auditoría por área (qué se revisó y cómo)
| Área | Resultado |
|---|---|
| Estructura del repositorio | [E] Coherente con el brief. Carpetas `evidence/test-results`, `evidence/transactions` ignoradas por git; informes sí versionados. |
| Contratos Solidity | [E+V forge 17/17] `TestToken` (mint libre, intencional, 6 decimales, símbolo LABX), `TestBatch` (atómico vs independiente, hash sensible a orden), mocks deliberadamente inseguros. `forge lint`: avisos `calls-loop`/`reentrancy-events` aceptados en el helper de laboratorio. **No** se ejecutó Slither/Mythril [N]. |
| Safe Protocol Kit / Safe 3/5 | [V] Flujo de 10 pasos y 4 negativos verificados leyendo el estado con un contrato ethers independiente (no el SDK): `tests/audit/p4-safe-3of5-validation.test.ts`. |
| EIP-712 | [V] Digest local == digest on-chain en 7 combinaciones extremas (operation 1, gas/refund no nulos, `data` de 4 KiB, nonce 2^200, value 2^256-1…). |
| Network Guard | [V] contra RPC proxy que cambia a 0x89: ni protocol-kit/viem ni ethers llegan a enviar (`G-A`); las firmas ethers llevan el chainId configurado (EIP-155) (`G-F`). Defectos F-02, F-09, F-10, F-11 corregidos. |
| Adaptadores hardware | [E+V plomería] F-05 corregido. Ver R-03/R-04 abajo. |
| Evidencias | F-06, F-07, F-08 corregidos. |
| Scripts de despliegue | [V] se ejecutaron en anvil local; con `LAB_CHAIN_ID=137` abortan; `.s.sol` revierten fuera de 31337/80002 (`DeployGuard.t.sol`). |
| Tests | 103 vitest + 17 forge. `npm run test:security` cubre solo `tests/security` y `tests/unit` (16 tests); las sondas de auditoría se ejecutan con `npm test`. |
| Documentación | [E] `SECURITY.md` sobreafirmaba que *todos* los scripts pasan por `runtime.ts`; corregido. `EXECUTION_STATUS.md` conserva recuentos por fase ya desactualizados (ver abajo). |

## 4. Sospechas descartadas por ejecución (sin defecto)
| ID | Qué se comprobó | Resultado |
|---|---|---|
| G-A | RPC que pasa a 0x89 tras conectar; envío por protocol-kit y por ethers | bloqueado; **0** métodos de envío reenviados al nodo |
| G-F | chainId de las transacciones firmadas | 31337 (el configurado), no el del RPC |
| S-A | digest local vs `getTransactionHash` on-chain, 7 variantes | idénticos |
| S-B | misma firma dos veces | cuenta una (SDK y validador); no cumple el umbral |
| S-C | gemela high-s (r, n−s, v') de una firma válida | no permite que un propietario ocupe dos huecos del quórum |
| S-D | firmas de tipo contrato (v=0), hash aprobado (v=1), eth_sign (v>30) falsas | el validador off-chain las reporta como problema; no las cuenta |
| N-A..N-D | replay tras ejecutar; dos propuestas con el mismo nonce; nonce+1 antes de tiempo; nonce incrementa en exactamente 1 por tx | todos rechazados / correctos |
| B-A | hashes de bytecode del fixture vs `@safe-global/safe-deployments` | los 8 coinciden (independiente del RPC con el que se leyó) |
| P4 | 10 pasos Safe 3/5 + 4 negativos con saldos y nonce sin cambios | 8/8 |

## 5. Revisado estáticamente, inferido, no probado, bloqueado, hardware
**Estático / inferido**
- R-01 [I] La guarda **no** detecta un RPC que miente sobre el estado (saldo, nonce, código) en una cadena permitida. Mitigación en el plan de Amoy: dos RPC + explorador.
- R-02 [E/I] La comprobación de cadena y el envío son dos peticiones HTTP distintas (ventana TOCTOU). Mitigado porque las transacciones se firman con el chainId configurado (EIP-155, [V] ethers); el camino viem/protocol-kit está bloqueado por la guarda ([V] `G-A`), no se verificó qué chainId firma viem si el RPC miente.
- R-03 [E] `signTypedData` de los adaptadores permite omitir `expectedAddress`; entonces solo se comprueba consistencia con la dirección que informa el propio dispositivo. Recomendación: exigir siempre la dirección de propietario del Safe. **No cambiado.**
- R-04 [E] Parámetros de Trezor (`metamask_v4_compat`, forma de la respuesta) sin verificar contra el SDK. Keystone: encoding de `signData` y convención de `v` sin verificar.
- R-05 [E] `lib/forge-std/` (vendored) contiene la clave privada pública y conocida de la cuenta #0 de Anvil en sus tests; no es secreto pero puede disparar escáneres. Recomendación: usar submódulo o excluir `lib/forge-std/test`.
- R-06 [E] La política es un prototipo: sin tope de importe en `approve` si `allowApprovals`, no marca transfers de importe 0 (envenenamiento de direcciones) ni limita el tamaño del batch.
- R-07 [E] DELEGATECALL y módulos: el Safe no los impide; el guard de transacciones no cubre la ruta de módulos (demostrado en TEST-010/012). El control real debe ser política off-chain + revisión.
- R-08 [E] El tratamiento del nonce `pending` desfasado se resolvió solo para 31337; en Amoy es [I].
- R-09 [E] Calidad de `EXECUTION_STATUS.md`: los recuentos por fase son históricos (7, 14, 59…), los totales vigentes son 103 vitest / 17 forge.
- R-10 [I] El historial de git publicado incluye el correo del autor en los commits (decisión del usuario, solo informativo).

**No probado / bloqueado**
- Amoy completo [N], incluido el soporte del opcode `MCOPY` (Cancun) que requieren los contratos compilados [B hasta el preflight].
- Gas de batches grandes y DoS por tamaño de batch [N].
- Persistencia cifrada de claves de laboratorio para operar entre procesos en Amoy [B: sin implementar].
- Static analysis de Solidity con herramientas dedicadas [N].

**Requiere hardware [H]**: HW-01 a HW-14 × Keystone 3 Pro, Ledger Flex, Trezor Safe 5/7 = 56 entradas, todas NOT TESTED; qué campos muestra cada pantalla (incl. `operation`, DELEGATECALL, MultiSend) es desconocido hasta probar dispositivos.

## 6. Notas de honestidad
- Mi sonda `S-C` falló al principio por un error **mío** de construcción (ethers no serializa una `s` no canónica); la reescribí construyendo los 65 bytes a mano. No era un defecto del producto.
- Las sondas de defectos están escritas para afirmar el comportamiento **seguro**; por eso aparecen como fallos antes de la corrección y pasan después. La salida previa se conservó en `evidence/reports/phase-2-probe-results.txt` y los comandos en `phase-2-command-log-baseline.txt` (antes de corregir) y `…-final.txt` (después).
- Las sondas `E-A` y `E-C` se reformularon (autocontenidas, sin depender de registros de ejecuciones previas) **después** de la ejecución previa a las correcciones; la evidencia previa corresponde a las versiones originales, que fallaban igualmente por la misma causa (campo/método inexistente).
- Un fallo de `bash` en un comando (comillas) no ejecutó nada ni dejó efectos; esos archivos se rehicieron con la herramienta de escritura.

## 7. Entregables de esta fase
`docs/PHASE_2_AUDIT_REPORT.md` (este), `docs/TEST_TRACEABILITY_MATRIX.md` (generada desde la evidencia real), `docs/AMOY_EXECUTION_PLAN.md`, `evidence/reports/phase-2-audit.json`, `evidence/reports/gas-measured-local.json`, `evidence/reports/phase-2-*.txt`, `tests/audit/*`.

## 8. Antes de Amoy (esperando revisión)
No se ejecutará nada en Polygon Amoy hasta que se revisen los hallazgos, el plan (`AMOY_EXECUTION_PLAN.md`, sección 11) y se aporten credenciales exclusivas de testnet.
