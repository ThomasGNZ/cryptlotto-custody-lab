# Fase 3.5: auditoría independiente y validación final

Fecha: 2026-12-01 · Base: `47a2b5b` (publicado); esta fase está commiteada en `6f9df9a` (local, sin push) · Entorno: Windows 11, Node 24.19.0, Foundry 1.10.1, Python 3.11.9, anvil local.

> **Esto no es una auditoría externa.** "Independiente" significa aquí: herramientas de terceros (Slither) y pruebas adversarias nuevas, escritas para **intentar romper** lo existente. Quien las ejecuta es el mismo equipo que construyó el laboratorio, con las limitaciones que eso implica. No se desplegó nada en Amoy, no se envió ninguna transacción (ni a Amoy ni al fork), no se usó Mainnet, ni fondos reales, ni claves productivas; no se tocó CryptLotto de producción; no se compró ni simuló hardware. No se añadieron funcionalidades: los únicos cambios de código son correcciones de lo que la auditoría encontró (sección 7).

Clasificación: **PASS / FAIL / BLOCKED / NOT TESTED**.

## 0. Resultado por objetivo
| # | Objetivo | Estado | Nota |
|---|---|---|---|
| 1a | Slither | **PASS** (ejecutado) | 11 resultados, 0 explotables; 1 Medium = falso positivo **justificado** |
| 1b | Mythril | **PASS (ejecutado, con límites)** | v0.24.8 vía Docker; 2 resultados Low aceptados, ninguno explotable; TestToken y TestBatch alcanzaron el límite de tiempo (no exhaustivo). Estaba BLOCKED por la mañana (ver 1.2) |
| 1c | Revisión manual de contratos | **PASS** (revisado) | sin fallos de control de acceso ni reentrancy con impacto; comportamientos inseguros **intencionales** documentados |
| 2 | Historial Git y secretos | **PASS** | 0 secretos reales; 1 hueco de `.gitignore` corregido. Ver `docs/SECRET_HISTORY_AUDIT.md` |
| 3 | Prueba manual en terminal real de Windows | **NOT TESTED** | guía y plantilla preparadas; la ejecuta el operador |
| 4 | Recuperación del Safe (10 combinaciones, owners, threshold, nonce, fugas) | **PASS tras corregir 1 defecto** | un Safe con threshold 2 se registraba como PASS |
| 5 | Diseño del arnés de Amoy | **PASS** (diseño entregado) · implementación **NOT TESTED** | `docs/AMOY_HARNESS_DESIGN.md`; sin código de envío |
| 6 | Procedimiento de ensayo con fork | **PASS** (diseño + viabilidad de solo lectura) · ensayo completo **NOT TESTED** | sección 6 y diseño sección 12 |
| 7 | Informes | **PASS** | los 4 documentos pedidos + guía TTY |

## 1. Solidity
### 1.1 Slither (ejecutado)
`slither-analyzer 0.11.6` en un venv aislado **fuera del repositorio** (no se añadió ninguna dependencia al proyecto). Comando: `slither . --filter-paths "node_modules|lib/|test/|script/" --json …` (proyecto Foundry; 28 contratos con dependencias analizados, 102 detectores). Resultados sin podar en `evidence/reports/slither-findings.json` (sin rutas de la máquina).

| ID | Detector | Impacto | Dónde | Veredicto y justificación |
|---|---|---|---|---|
| SL-01 | uninitialized-local | Medium | `TestBatch._independent` (`ok`) | **Falso positivo justificado:** `ok` se asigna en **todas** las rutas (`ok = r` en el `try`, `ok = false` en el `catch`) antes de leerse; el valor por defecto `false` es además el deseado. No se cambió el código: inicializarlo solo silenciaría el detector |
| SL-02 | missing-zero-check | Low | `MockGuard.constructor` | Verdadero, aceptado (mock): `denied = address(0)` solo significa "no se deniega nada" |
| SL-03..06 | calls-loop (×4) | Low | `TestBatch._atomic` / `_independent` | Verdadero, **por diseño**: el contrato modela llamadas por operación en un bucle. `ops.length` sin tope podría agotar el gas del propio llamante; la política off-chain limita los batches a 25 |
| SL-07, 08 | reentrancy-events | Low | `TestBatch._atomic` / `_independent` | Verdadero, impacto bajo: se emite el evento tras la llamada externa; un token malicioso podría reentrar y reordenar logs. No se escribe estado tras la llamada y los fondos solo se mueven desde `msg.sender`; el token es `immutable` (el de laboratorio) |
| SL-09 | assembly | Info | `DelegateWriter` | Verdadero, **intencional**: sobrescribe el slot 0 (puntero al singleton) al ser DELEGATECALLed para demostrar el riesgo (TEST-010) |
| SL-10, 11 | constable-states / immutable-states | Optimization | `MockGuard` | Verdadero, solo optimización de gas en un mock |
**Sin hallazgos High; el único Medium es un falso positivo justificado.** `TestToken` no tiene hallazgos. Alcance excluido: OpenZeppelin 5.6.1 y forge-std (terceros), `test/` y `script/` (el modo Foundry de Slither no los compila; `DeployTestContracts.s.sol` y su guarda de cadena se revisaron a mano y tienen su prueba en `test/DeployGuard.t.sol`).

### 1.2 Mythril (ejecutado en la verificación final; antes BLOCKED)
**Historial honesto:** por la mañana figuraba **BLOCKED**: `pip install mythril` falló en Windows (ruedas `pyethash` y `blake2b-py`, requieren Rust y compilador C) y el daemon de Docker no estaba activo. Durante las verificaciones finales el daemon de Docker Desktop estaba disponible, se descargó la imagen oficial `mythril/myth` (1,02 GB) y **se ejecutó**. El informe anterior que decía "BLOCKED" era correcto en ese momento y se corrige aquí.

- **Herramienta:** Mythril v0.24.8, contenedor con `--network none` (análisis sin red).
- **Entrada:** bytecode **runtime** de los 5 contratos del laboratorio (`forge build`), sin mapeo a código fuente; no se analizan los constructores.
- **Parámetros:** `--execution-timeout 150 --max-depth 24`.
- **Resultados** (`evidence/reports/mythril-findings.json`):

| Contrato | Resultado | Duración | Notas |
|---|---|---|---|
| TestToken | 1 Low: SWC-116 "dependencia de variable de entorno" en `permit` (selector `0xd505accf`) | 158 s (**límite de tiempo alcanzado**) | **Esperado y aceptado**: ERC-2612 compara `deadline` con `block.timestamp`; la manipulación de segundos del minero no amplía de forma útil una firma de allowance. Comportamiento estándar de OpenZeppelin |
| TestBatch | 0 | 156 s (**límite de tiempo alcanzado**) | el bucle sobre `ops` genera explosión de estados: ausencia de resultados **no es una prueba exhaustiva** |
| MockModule | 1 Low: SWC-107 "llamada externa a dirección proporcionada por el usuario" en `exec` | 28 s | **Intencional** (mock): demuestra que un módulo habilitado salta el quórum (TEST-012) |
| MockGuard | 0 | 18 s | — |
| DelegateWriter | 0 | 7 s | analizado en solitario: su peligro (sobrescribir el slot 0) solo existe cuando un Safe lo llama por DELEGATECALL, y esa situación no se modela |
**Sin hallazgos High ni Medium.** Limitaciones: análisis de bytecode, tiempo limitado, contratos analizados por separado; no sustituye a una revisión manual ni a fuzzing.

### 1.3 Revisión manual (permisos, llamadas externas, reentrancy, control de acceso)
| Contrato | Control de acceso | Llamadas externas / reentrancy | Observaciones |
|---|---|---|---|
| `TestToken` | `mint` **sin restricción** (cualquiera acuña) | solo OpenZeppelin ERC-20/Permit | **Intencional** (token de laboratorio sin valor; `LAB_NOTICE`, símbolo `LABX`). Es **inseguro por diseño**: nunca debe existir fuera de 31337/80002; los scripts de despliegue revierten en otras cadenas |
| `TestBatch` | sin roles; cualquiera puede llamar | `transferFrom(msg.sender, …)` en bucle; `try/catch` en modo independiente | Solo mueve fondos de **quien llama** (no hay forma de gastar la allowance de otro). El modo independiente puede ejecutar parcialmente: el éxito del Safe **no** implica éxito de cada operación (TEST-008). Hash de lote sensible al orden |
| `MockModule` | `exec` **abierto a cualquiera** | llama a `execTransactionFromModule` | **Intencional**: demuestra que un módulo habilitado salta el quórum (TEST-012). Nunca habilitar en un Safe real |
| `MockGuard` | sin setters tras el constructor | vista pura | bloquea DELEGATECALL y un destino; `checkAfterExecution` vacío; puede dejar un Safe inutilizable si se deniega un destino necesario |
| `DelegateWriter` | — | `sstore(0, v)` | **Destructivo por diseño** (TEST-010) |
| `DeployTestContracts.s.sol` | — | — | revierte salvo en 31337/80002 |
No se encontraron: reentrancy explotable, desbordamientos (0.8.28), `selfdestruct`, `tx.origin` ni llamadas de bajo nivel sin comprobar; la única dependencia de tiempo es la comparación de `deadline` con `block.timestamp` en `permit` (OpenZeppelin ERC-2612, esperada; también la señala Mythril, SWC-116). **No se hizo**: fuzzing/invariantes ni verificación formal.

## 2. Historial Git y secretos → **PASS**
Detalle en `docs/SECRET_HISTORY_AUDIT.md`: 4 commits, 282 blobs, 20 rutas eliminadas, mensajes de commit y objetos no alcanzables; **0 secretos reales**. Hallazgo **F35-01**: `keystore.json` no estaba ignorado (corregido y vigilado por sondas). La prueba de mutación (clave, frase BIP-39, PEM y token plantados en una rama temporal) detectó los 4 sin imprimir ningún valor.

## 3. Windows TTY → **NOT TESTED**
Guía: `docs/WINDOWS_TTY_MANUAL_TEST.md`. Plantilla: `evidence/manual/windows-tty-manual-test.json` (10 pasos, todos sin responder). `npm run manual:tty:check` devuelve **NOT TESTED (código 2)** y **rechaza un PASS escrito a mano**: el estado se calcula de las observaciones y exige operador, fecha, entorno y una frase de atestación literal. Probado con 5 tests (`p10`). **No se ejecutó ni se declara PASS**: este entorno no tiene un TTY real.

## 4. Recuperación del Safe (las 10 combinaciones 3-de-5)
Revisión independiente con 7 pruebas nuevas (`tests/audit/p9-recovery-independent.test.ts`) escritas para romperla; se ejecutaron **antes** de corregir (`evidence/reports/phase-3-5-recovery-probes-before-fix.txt`: **4 de 7 fallaron**).
| Qué se comprobó | Antes | Después |
|---|---|---|
| Exactamente C(5,3)=10 subconjuntos distintos, cada uno validado off-chain y con `checkNSignatures` | PASS | PASS |
| **Threshold exacto 3**: un Safe con los 5 owners correctos pero threshold **2** (o **1**) | **FAIL del laboratorio: se registraba como PASS** (3 firmas también satisfacen un 2-de-5) | FAIL ("threshold is 2, the 3/5 architecture requires exactly 3") |
| threshold 4 o 5 (3 firmas insuficientes), 6.º owner | FAIL / FAIL | FAIL / FAIL |
| **Nonce**: informado y verificado (sin cambio en una comprobación de solo lectura; +1 exacto tras ejecutar una) | no se leía | se lee antes y después; cualquier otro valor ⇒ FAIL |
| Sin material de claves en lo que devuelve la comprobación ni en las evidencias (claves ni firmas) | PASS | PASS (y los tests de procesos separados escanean salida, stderr e informes) |
**Defecto F35-02 (media-alta, corregido):** `evaluateRecovery` no exigía que el threshold fuera 3; **F35-03 (media, corregido):** no se verificaba ni registraba el nonce. Ahora el informe incluye `onchain_threshold`, `nonce_before`, `nonce_after`, y PASS exige threshold = 3 y nonce coherente. Los tests de procesos separados (`owners-recovery.test.ts`, 17) se volvieron a ejecutar con la versión corregida.
Modificación de tests existentes: en `tests/security/owners-recovery.test.ts` el ayudante `full()` incluye ahora threshold y nonce (PASS exige más) y el barrido de mutaciones añade 4 casos; no se debilitó ninguna aserción.

## 5. Preparación de Amoy → **PASS (diseño)**
`docs/AMOY_HARNESS_DESIGN.md`: manifiesto aprobado por hash, listas blancas de contratos (dirección + `codeHash`) y de operaciones (selector), límites de gas y de fondos, verificación previa y posterior con dos RPC, diario append-only con cadena de hashes y verificador independiente, condiciones de aborto y pruebas del propio arnés. **No se implementó el envío.** Implementación: **NOT TESTED**.

## 6. Ensayo con fork → diseño **PASS**; ensayo completo **NOT TESTED**
Procedimiento en el diseño (sección 12). Viabilidad comprobada **solo con lecturas** el 2026-12-01: `anvil --fork-url` de Amoy en el bloque 54 325 567 arranca con chain id 80002 [PASS]; el código del Safe y el probe MCOPY funcionan en el fork [PASS]; `anvil_setBalance` funciona [PASS; no es una transacción]; el preflight contra el fork da **NO-GO esperado** solo por C04 (la cabeza de un fork fijado no avanza) y el resto PASS. Diferencia relevante: `gasPrice` del fork 32,1 gwei frente a 79,9 reales ⇒ el coste en fork **subestima** el real. Evidencia: `evidence/reports/amoy-fork-rehearsal-preflight-2026-12-01T18-06-09Z.json` (renombrado para no confundirlo con una ejecución real sobre Amoy). No se envió ninguna transacción al fork.

## 7. Hallazgos nuevos de esta fase
| ID | Sev. | Hallazgo | Estado |
|---|---|---|---|
| F35-01 | Media | `keystore.json` y nombres de wallet/clave no estaban en `.gitignore` | **Corregido** (+ sondas CRITICAL) |
| F35-02 | Media-alta | Recuperación de owners: un Safe con threshold 1 o 2 y los owners correctos se registraba PASS | **Corregido** (+7 tests) |
| F35-03 | Media | Recuperación: el nonce no se leía ni verificaba | **Corregido** |
| F35-04 | Info | Slither: 11 resultados, ninguno explotable; SL-01 falso positivo justificado | Documentado |
| F35-05 | Info | Mythril: BLOCKED por la mañana (pip y Docker); **ejecutado** en la verificación final al disponer del daemon de Docker: 2 Low aceptados (SWC-116 en `permit`, SWC-107 en el mock) | Ejecutado |
| F35-06 | Info | El informe de fork-preflight podía confundirse con una ejecución real | Renombrado |
| F35-07 | Info | Residuos locales: 59 objetos huérfanos (mis pruebas de mutación) en la base de datos de git | Podados; nunca se empujaron |

## 8. Pruebas ejecutadas y resultados (reproducibles; log: `evidence/reports/phase-3-5-command-log.txt`)
| Suite | Comando | Resultado |
|---|---|---|
| Solidity | `forge build`, `forge test` | OK · **17/17** |
| Tipos | `npm run typecheck` | OK |
| Todo vitest | `npm run test:report` | **236 PASS / 0 FAIL** en 28 archivos (224 previos + 12 nuevos: p9 ×7, p10 ×5) |
| Seguridad + unitarias | `npm run test:security` | **72/72** |
| Auditoría estática | `npx tsx scripts/audit.ts` | 0 CRITICAL / 0 WARNING / 20 INFO |
| Historial | `npx tsx scripts/scan-history.ts` | 0 hallazgos reales |
| Evidencias CUS-002 | `npm run evidence:report` | 17 registros: 15 PASS, 2 NOT TESTED; 56/56 hardware NOT TESTED |
| Manual TTY | `npm run manual:tty:check` | **NOT TESTED (código 2)** |
| Slither | ver 1.1 | ejecutado, 11 resultados triados |
| Mythril | ver 1.2 | **PASS (ejecutado, con límites)**: 2 Low aceptados |

## 9. Riesgos pendientes
1. Prompt oculto en TTY real de Windows **NOT TESTED** (manual, tuyo).
2. Mythril ejecutado con límite de tiempo (TestToken y TestBatch: resultado no exhaustivo); **sin fuzzing ni invariantes** (Echidna y Medusa no instalados) y **sin verificación formal** (Halmos y Certora no instalados): pendientes.
3. Sin arnés de ejecución en Amoy (solo diseño) ni ensayo completo con fork.
4. Las claves de laboratorio siguen siendo de software (no HSM); claves y passphrase en memoria durante la ejecución.
5. La política off-chain es consultiva; limitaciones en `docs/POLICY_ENGINE.md`.
6. El escáner de historial es heurístico y solo ve la base de datos local; el *secret scanning* de GitHub **NOT TESTED**.
7. TEST-001, 002, 016 y posteriores al 018: **NOT TESTED** (texto del Documento 11 no proporcionado). 0 pruebas CUS-002 completas; 56/56 pruebas con hardware **NOT TESTED**.

## 10. Bloqueantes restantes antes de cualquier ejecución en Amoy
| # | Bloqueante | Tipo |
|---|---|---|
| B-1 | Revisión de este informe y aprobación expresa de la fase siguiente | **[OP]** |
| B-2 | Aprobar el diseño del arnés y los topes (`AMOY_HARNESS_DESIGN.md`, sección 13) | **[OP]** |
| B-3 | Prueba manual TTY ejecutada por el operador y registrada (PASS) | **[OP]** |
| B-4 | Generar keystore, financiar el deployer (≈ 1 POL de testnet), fijar `LAB_DEPLOYER_ADDRESS_ACK`, elegir RPC | **[OP]** |
| B-5 | Implementar el validador, el arnés y el ensayo con fork (sin envío a Amoy hasta aprobación) | **BLOCKED** (pendiente de tu aprobación) |
| B-6 | ~~Mythril~~: resuelto (ejecutado); quedan opcionales fuzzing/invariantes y verificación formal | opcional |

**No avanzo a Amoy ni a la fase siguiente.** Espero tu revisión y tu aprobación expresa.

## 11. Verificaciones finales posteriores al commit `6f9df9a` (2026-12-01)
Solicitadas antes de cualquier push. Nada de lo siguiente envió transacciones ni usó red de escritura; el Mythril se ejecutó con `--network none`.

### 11.1 Documentos
`PHASE_3_5_EXECUTION_STATUS.md`, `PHASE_3_5_INDEPENDENT_AUDIT.md` y `EXECUTION_STATUS.md` ya reflejan que la fase está commiteada en `6f9df9a` (solo local) y que Mythril se ejecutó. **PASS**.

### 11.2 Escaneo inicial de todo el historial, incluido `6f9df9a` → resultado histórico; reemplazado por la actualización 11.5
Cobertura: **5 commits**, 399 objetos, 297 blobs (todos leídos como texto), 195 rutas que han existido, 20 eliminadas, mensajes de commit y 17 objetos no alcanzables (copias intermedias en staging, también analizadas). Resultados por clase: 136 hashes/valores no clave, 7 claves/frases **públicas** de Anvil, 6 constantes desechables de test, 4 no-credencial, 4 vectores sintéticos, 2 constantes públicas de terceros (forge-std); **0 reales, 0 por revisar**.

| Comprobación pedida | Resultado |
|---|---|
| Claves privadas | **PASS**: ninguna real; las 7 coincidencias son la clave pública de Anvil (en tests de forge-std ya eliminados, en tests propios que prueban su rechazo y en la lista del escáner) |
| Mnemonics | **PASS**: solo la frase pública `test … junk` de Anvil/Hardhat; ninguna otra frase BIP-39 con checksum válido |
| Passphrases | **PASS**: 6 constantes desechables **solo en `tests/`**; ningún literal de passphrase fuera de tests |
| Tokens y credenciales | **PASS**: 0 reales (GitHub, AWS, Google, Slack, JWT, URL con credenciales, `Bearer`, claves de API); 4 vectores sintéticos y 2 constantes upstream de forge-std |
| Archivos `.env` | **PASS**: nunca existió un `.env` en el historial (solo `.env.example` con marcadores); `HEAD` no contiene `.env` ni `.lab-keys/` |
| Keystores | **PASS**: ningún keystore ni estructura de keystore en el historial (nombres de archivo y contenido); `.lab-keys/` y `keystore*.json` están ignorados (sondas) |
| Secretos en archivos eliminados | **PASS**: 20 rutas eliminadas, todas de `lib/forge-std/test/`; solo contienen la clave/frase públicas y vectores de forge-std |
El escáner ahora acepta `--out <ruta>` para escribir el informe fuera del árbol de trabajo (así una verificación no ensucia `git status`).

### 11.3 El commit `6f9df9a` no contiene archivos sensibles → **PASS**
32 archivos; **ningún** nombre sensible (`.env`, keystores, `*.pem`, `*.key`, `UTC--`, `wallet*.json`, mnemónicos, semillas); 0 líneas añadidas con PEM, `ghp_`, `AKIA`, `xox*-` o `"ciphertext"`; 17 valores hex de 32 bytes añadidos (hashes de transacción y código en informes de evidencia, todos clasificados por el escáner como no-clave); 0 archivos rastreados que coincidan con `.gitignore`.

### 11.4 Slither y Mythril: registros de ejecución previa (estado actual actualizado en 11.5)
| Herramienta o análisis | Estado | Detalle |
|---|---|---|
| **Slither 0.11.6** | **EJECUTADO PREVIAMENTE; no disponible para reejecución en la revisión 2026-12-07** | El artefacto versionado registra 11 resultados. La repetibilidad actual no se confirmó: ejecutable/venv ausente. |
| **Mythril v0.24.8** | **EJECUTADO PREVIAMENTE; no disponible para reejecución en la revisión 2026-12-07** | El artefacto versionado registra 5 contratos, 2 Low aceptados, y timeout en TestToken/TestBatch; no es análisis exhaustivo. Docker daemon no disponible ahora. |
| Echidna, Medusa (fuzzing/invariantes) | **No disponibles** (no instalados) | análisis **pendiente** |
| Halmos, Certora (verificación formal) | **No disponibles** (no instalados) | análisis **pendiente** |
| Aderyn | **No disponible** (no instalado) | opcional, pendiente |
| Revisión manual de contratos | **Hecha** | sección 1.3 |
| Contratos de terceros (OpenZeppelin 5.6.1, forge-std) | **Fuera de alcance** de los findings | |

### 11.5 `git status`
Se confirma al terminar esta verificación (tras el commit de estos cambios): el árbol debe quedar **limpio** y la rama **un commit por delante o más de `origin/master`, sin push**.

### 11.5 Verificación repetida antes del push (2026-12-07)

Esta sección **sustituye el veredicto de escaneo** de 11.2 para la revisión actual. Se volvió a ejecutar `npx tsx scripts/scan-history.ts --out evidence/reports/secret-history-scan.json` sobre el objeto Git local completo y refs locales. HEAD `214eefa2b41428933518ca4f8c5747aa0b968312`; `6f9df9a` es ancestro incluido.

| Comprobación | Resultado observado |
|---|---|
| Cobertura de historial y blobs | **PASS de cobertura local**: 25 commits, 582 objetos, 371 blobs textuales, 7.081.355 bytes; 17 blobs inalcanzables, 20 rutas eliminadas, 0 padres ausentes, 0 blobs binarios o >2 MiB omitidos |
| Secretos confirmados | **PASS del detector**: 0 confirmados; 0 candidatos hex sin clasificar; `secrets_printed: false` |
| Coincidencias que requieren revisión | **REVIEW_REQUIRED**: 2 coincidencias `credential-literal` en `review/REMEDIATION_DIFF.patch`, del mismo valor; una coincidencia exacta en un test de passphrase efímera de `tests/audit/history-provenance.test.ts`. El valor no se imprime ni se almacena en este informe. Es consistente con una fixture de laboratorio, sin señales de credencial real; el detector no la clasifica automáticamente y devuelve código 1. |
| `.env`, keystores, claves y archivos eliminados | **PASS por escaneo local**, sin coincidencias confirmadas. Solo `.env.example` está permitido; ningún archivo sensible por nombre está dentro de `6f9df9a`. |
| Ruta marcada por nombre | `src/security/secrets.ts` es código fuente de redacción, no un archivo de credenciales, y no está en `6f9df9a`. |
| Estado del remoto | **BLOCKED**: `git ls-remote` falló por DNS; el escaneo no verifica objetos de GitHub que no existan localmente. |
| Estado de Slither/Mythril en esta sesión | **No reejecutados**: Slither y Mythril no están disponibles en PATH; el daemon Docker no está activo. Los JSON versionados son evidencia de ejecuciones anteriores: Slither 0.11.6 registró 11 findings; Mythril v0.24.8 registró 5 contratos, 2 hallazgos Low aceptados y timeout en TestToken/TestBatch. Los timeouts no son análisis exhaustivos. |
| Archivos sensibles en `6f9df9a` | **PASS por nombres y cobertura de blobs**: 32 rutas, 0 nombres sensibles; commit incluido en la historia local escaneada. |
| Árbol de trabajo | **FAIL de limpieza**: hay cambios y archivos de revisión sin seguimiento; se preservan y no se descartan. |

No se hizo push. El resultado de escaneo local no equivale a certificación del remoto; por el `REVIEW_REQUIRED`, la consulta remota bloqueada y el árbol sucio, no afirmo que el repositorio esté listo para publicar.
