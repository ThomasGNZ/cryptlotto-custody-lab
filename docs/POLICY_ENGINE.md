# Motor de políticas (prototipo de laboratorio)

`src/decoder/decode.ts` + `src/security/txPolicy.ts`. Decodifica una `SafeTransaction` (incluido el contenido de un MultiSend) y la evalúa contra una política **off-chain**. **No es un control de producción aprobado y el Safe no lo aplica por sí mismo**: solo sirve si el flujo de firma lo consulta antes de firmar.

## Reglas
| Regla | Qué detecta | Configuración (por defecto) | Pruebas |
|---|---|---|---|
| `no-delegatecall` | cualquier `operation=1` | `allowDelegateCall=false` | P3, P6, P8, TEST-010/013 |
| `delegatecall-target-not-allowed` | DELEGATECALL a un destino fuera de la lista, aun con `allowDelegateCall=true` | `delegateCallTargets` (por defecto: MultiSend y MultiSendCallOnly canónicos) | P8 |
| `no-admin` | addOwner/removeOwner/swapOwner/changeThreshold/disableModule (+ las de abajo) | `allowAdmin=false` | P8, TEST-009/012/013 |
| `no-module-guard-fallback` | enableModule, setGuard, setModuleGuard, setFallbackHandler, **incluso con `allowAdmin=true`** | `allowModulesAndGuards=false` | P8, TEST-012 |
| `no-approve` / `no-permit` | `approve` y `permit` (concesión de allowance) | `allowApprovals=false` | P3, P6, P8, TEST-011 |
| `no-unlimited-allowance` | approve/permit ≥ 2^128 (ilimitado o casi) | siempre que no se permitan aprobaciones | P3 (D-C), P8 |
| `approval-over-cap` | approve/permit sobre el tope cuando se permiten | `maxApproval` | P6 |
| `no-transferFrom` | `transferFrom` | siempre | TEST-013 |
| `token-allowlist` / `recipient-allowlist` | transfer a token o destinatario no permitido | `tokens`, `recipients` | TEST-006/007/013 |
| `max-amount` | importe por transferencia | `maxAmount` | TEST-013 |
| `no-zero-transfer` | transferencias de importe 0 (envenenamiento de direcciones) | `allowZeroTransfers=false` | P6, P8 |
| `batch-too-large` / `empty-batch` | MultiSend con más de N llamadas internas o vacío | `maxBatchSize=25` | P6 |
| `no-native-value` | **cualquier** llamada con `value > 0` (envío nativo, o `msg.value` sobre token/admin/desconocida) | siempre | P8, TEST-013 |
| `no-unknown-call` | selector no reconocido (incluye `increaseAllowance`, ERC-721/1155…) | siempre | P3, TEST-013 |
| (decoder) `MULTISEND_SELECTOR_AT_UNKNOWN_TARGET` | selector `multiSend` en una dirección que no es el MultiSend canónico → `unknown`, crítico | direcciones canónicas | P3 (D-A) |
| (decoder) `ADMIN_SELECTOR_NOT_SELF_CALL` | selector de administración enviado a un destino que no es el propio Safe → crítico | — | P8 |

Verificación de intención (`verifyTransferIntent`): compara token, destinatario e importe esperados con lo decodificado.

## Limitaciones que siguen vigentes
1. **Es consultivo, no vinculante.** Nada impide a un propietario firmar algo rechazado por la política; hace falta integrarlo en el flujo de firma y/o complementarlo con un Guard on-chain (que a su vez puede dejar el Safe inutilizable y **no** cubre la ruta de módulos).
2. **Módulos:** una transacción lanzada por un módulo habilitado (`execTransactionFromModule`) **no pasa por el Safe como `execTransaction` firmada** y la política no la ve. Solo se puede prevenir impidiendo `enableModule` y revisando los módulos activos on-chain.
3. **Guards/handlers ya instalados:** la política no lee el estado actual del Safe (guard, módulos, fallback handler); solo evalúa la transacción propuesta.
4. **Decodificador de lista cerrada:** solo reconoce ERC-20 (`transfer`, `approve`, `transferFrom`, `permit`), las funciones de administración de Safe y `multiSend`. Todo lo demás (ERC-721/1155/777, `increaseAllowance`, llamadas a contratos de negocio) se marca `unknown` y se rechaza: es seguro pero poco expresivo. No se decodifica un ABI arbitrario.
5. **MultiSend anidado** y batches construidos fuera de `protocol-kit`: la decodificación depende de `decodeMultiSendData` del SDK; el anidamiento no tiene prueba específica.
6. **Heurísticas de importe:** "casi ilimitado" = ≥ 2^128 unidades; no hay límites acumulados, diarios ni por velocidad; el tope `maxAmount` es por operación. Las particularidades de ciertos tokens (p. ej. `approve` de no-cero a no-cero que revierte) no se modelan.
7. **Allowances por firma:** un `permit` firmado fuera de cadena y presentado por un tercero **no** es una transacción del Safe y no se ve; solo se detecta si el Safe lo envía.
8. **Listas estáticas** de tokens, destinatarios y destinos de DELEGATECALL: no hay gobierno ni caducidad de listas.
9. **Sin firma de la propia política:** la configuración no está autenticada ni versionada criptográficamente.
10. **Direcciones MultiSend conocidas** vienen del fixture de Safe v1.4.1; otras versiones o despliegues no canónicos se tratan como desconocidos (lado seguro).
11. Ninguna de estas reglas se ha probado con hardware real: lo que cada dispositivo muestra al firmante es independiente de la política y sigue **NOT TESTED**.
