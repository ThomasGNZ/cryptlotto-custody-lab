# Remediation Report — CryptoLotto Custody Lab

## Resumen

Se cerraron en el laboratorio local los dos hallazgos de metodología de la auditoría independiente de `7ce926f`: clasificación `PUBLIC_SAFE_CODEHASH` basada en evidencia semántica y trazabilidad histórica basada en árboles de commits y relaciones padre-hijo. Se añadieron pruebas automatizadas y se regeneró `evidence/reports/secret-history-scan.json` después de los cambios.

El informe JSON es la autoridad para el SHA completo de la instantánea escaneada, el inventario y la cobertura. Se agrega en el commit posterior al escaneo; por definición no puede contener el hash del commit que contiene esa misma versión.

## Cambios

### Clasificación Safe codehash

- Se implementó `src/security/safeCodeHash.ts` para validar el formato y extraer registros JSON/Markdown solo de campos identificados como contrato, dirección y `codeHash`.
- La clasificación requiere coincidencia exacta de chain ID 80002, versión 1.4.1, contrato, dirección y codehash contra el deployment canónico de `@safe-global/safe-deployments` y `fixtures/safe-v1.4.1-amoy.json`.
- Se eliminó la dependencia de una ruta o fila Markdown como autoridad. Los valores no demostrados permanecen `REVIEW_REQUIRED`.
- `@safe-global/safe-deployments` se fijó como dependencia directa exacta en `package.json` y `package-lock.json` para evitar depender de la estructura transitiva de `protocol-kit`.
- Las apariciones históricas de un mismo valor pueden heredar la clasificación únicamente después de que otra aparición del valor haya pasado la validación exacta.

### Trazabilidad

- `src/security/historyProvenance.ts` compara snapshots de árboles completos con todos los padres locales disponibles.
- El JSON registra la primera aparición, presencia por commit, apariciones por ruta/blob/línea y eventos de persistencia, cambio de blob, adición o desaparición de ruta, eliminación y reaparición.
- Si falta un padre relevante, la historia marca `ancestryComplete: false`, deja `firstCommit` como `null` y no presenta el primer commit visible como introducción verificada.
- La clasificación ahora recorre la ascendencia del commit, conserva varias primeras introducciones en `firstCommits`, y registra padres directos en eventos para que ramas independientes no dependan del orden de snapshots.
- La relación antigua entre diff de blob y lista de commits fue retirada como evidencia de introducción.
- La revisión focalizada posterior sustituyó la dependencia del orden de snapshots por búsquedas de presencia en la ascendencia real. `firstCommits` conserva introducciones verificadas en ramas independientes; `firstCommit` solo se informa cuando hay exactamente una y el grafo completo está disponible. Los eventos incluyen sus padres directos y `REAPPEARED_AFTER_REMOVAL` requiere valor en una ascendencia conocida y ausencia en los padres directos.
- Las pruebas DAG cubren dos introducciones independientes, una rama sin el valor, merge que hereda de un padre, desaparición/reaparición y padres incompletos; las pruebas existentes cubren cambio de ruta y de blob conservando el valor.

### Pruebas y evidencia

- `tests/audit/history-provenance.test.ts` contiene pruebas positivas y negativas para Safe codehash y escenarios de cronología histórica.
- `scripts/scan-history.ts` ahora devuelve código 1 si quedan candidatos sin clasificar; no fuerza resultados favorables. El código 0 se devuelve solo si no hay hallazgos confirmados ni candidatos sin clasificar.
- El detector de literales de passphrase exige una asignación con nombre de campo/variable de credencial; ya no interpreta una etiqueta en español seguida de un nombre de archivo como credencial. La prueba incluye el falso positivo histórico y casos positivos JSON/variable.
- La evidencia final conserva identificadores no reversibles de forma práctica, commits, rutas y blobs, nunca valores de candidatos.

## Clasificación del escaneo final

**VERIFIED:** el inventario reporta 135 ocurrencias de candidatos válidos como escalares secp256k1, con 112 valores distintos en la cronología:

| Clasificación | Ocurrencias |
|---|---:|
| `HASH_EVIDENCE` | 85 |
| `ANVIL_BROADCAST_HASH` | 14 |
| `ANVIL_EVENT_TOPIC` | 1 |
| `PUBLIC_SAFE_CODEHASH` | 32 |
| `PUBLIC_LIBRARY_CONSTANT` | 1 |
| `PUBLIC_TEST_DERIVATION` | 2 |
| `REVIEW_REQUIRED` | 0 |

Los 32 registros Safe son ocurrencias, no 32 hashes distintos. Se verificaron 8/8 pares contract/address/codeHash entre la dependencia fijada y el fixture local. No se confirmó ningún secreto en el resultado heurístico; esto no certifica ausencia de todos los formatos posibles.

**Hallazgos de texto:** dos coincidencias `credential-literal` en el parche de revisión permanecen como `REVIEW`; ambas remiten al mismo literal de prueba, verificado por coincidencia exacta con el test local. No hay secreto confirmado, pero el escáner no las clasifica automáticamente y sale con 1 / `REVIEW_REQUIRED`.

**Cambio metodológico:** los candidatos Safe ya no se aprueban por su ruta o por aparecer en una tabla. Los valores que coinciden exactamente con los registros canónicos se clasifican por valor; los valores no demostrables deben quedar en `REVIEW_REQUIRED`. Las demás clases mantienen la justificación registrada en JSON.

## Validación

| Comprobación | Estado | Resultado |
|---|---|---|
| `npm run test:history-audit` | **VERIFIED** | 14 aprobadas, 0 fallidas |
| `npm run typecheck` | **VERIFIED** | Exit code 0 |
| `npm ls @safe-global/safe-deployments --depth=0` | **VERIFIED** | Dependencia directa 1.37.67 disponible localmente; no se instaló ni descargó nada durante la tarea |
| Escáner de historial | **VERIFIED** | Ejecutado sobre HEAD completo; exit code 1 por dos findings `credential-literal` conservados como `REVIEW`; 0 secretos confirmados y 0 candidatos hex sin clasificar |
| Suite Vitest completa | **VERIFIED** | 236 aprobadas en 28 suites, ejecutadas contra Anvil local; 14 tests históricos se ejecutan separadamente con Node |
| `forge build` / `forge test` | **VERIFIED** | build exit 0; 17/17 pruebas Solidity. Foundry 1.10.1; se observó warning de permisos al guardar signature cache en perfil local |
| Slither | **EJECUTADO** | 0.11.6; 11 findings iguales al set anterior; JSON válido; exit -1/4294967295 sin normalizar |
| Mythril | **EJECUTADO** | 0.24.8; 5 contratos, 2 Low; 2 análisis alcanzaron timeout a 150 s |
| Anvil | **VERIFIED local** | Anvil 1.10.1 y tests Vitest contra loopback local |
| Hardware físico | **NOT TESTED** | No se compró ni usó hardware; mocks no equivalen a pruebas físicas |
| GitHub remoto en vivo | **BLOCKED** | DNS; refs en vivo vacías, referencia local de seguimiento separada |
| Amoy, Mainnet, despliegues y transacciones | **NOT TESTED** | No se usaron redes públicas ni se enviaron transacciones |

## Revisión DAG focalizada

**VERIFIED:** la ejecución del escáner posterior al cambio cubrió HEAD `214eefa2b41428933518ca4f8c5747aa0b968312`: 25 commits, 590 objetos, 375 blobs textuales, cero enlaces padre ausentes y cero blobs omitidos. Mantiene 135 ocurrencias triageadas y 112 valores distintos. Dos detecciones `credential-literal` de la copia diff con ejemplos de prueba permanecen como `REVIEW`; por eso el proceso devolvió exit code 1. No se confirmó ningún secreto ni quedaron candidatos hex sin clasificar.

Diff focalizado sin commit: `review/HISTORY_PROVENANCE_DAG_FIX.patch`.

## Commits y Git

Las correcciones se guardaron en commits locales descriptivos, sin amend, reset, rebase, force push ni push. Los commits principales de implementación son:

- `303e3f5` — reglas Safe codehash y procedencia histórica con pruebas.
- `e052824` — fallo cerrado del escáner si hay candidatos sin clasificar.
- `b9036d6` — clasificación estructural de topics Anvil.
- `fa7e094` — consistencia de triage Safe por valor validado.
- `67af0ff` — veredicto explícito de triage completo.
- `877ec28` — Safe deployments como dependencia directa fijada.
- `ae7dd37` — ajuste del detector de literales passphrase y documentación.
- `f76a8ec` — falsos positivos de prose evitados con pruebas negativas/positivas.
- `3987aa5` — procedencia no verificada cuando falta un snapshot padre, con cobertura en pruebas.

Los commits adicionales de documentación, evidencia y artefactos de revisión se enumeran en `git log`. `master` sigue siendo local y está por delante de la ref local `origin/master`; la conexión DNS impidió validar el remoto vivo.

## Artefactos y límites

- Evidencia: `evidence/reports/secret-history-scan.json`.
- Revisión del historial Git: `docs/SECRET_HISTORY_AUDIT.md`.
- Informe de Fase 3.6: `docs/PHASE_3_6_AUDIT_REPORT.md`.
- Estado de ejecución: `docs/EXECUTION_STATUS.md`.
- Diff completo desde `7ce926f`: `review/REMEDIATION_DIFF.patch`.
- Diff de la corrección DAG actual: `review/HISTORY_PROVENANCE_DAG_FIX.patch`.

El escáner es heurístico y cubre el almacén Git local. No prueba la historia actual de GitHub, forks/clones, secretos cifrados desconocidos ni datos binarios que excedan sus límites. Los 17 blobs inalcanzables que el escáner identificó no reciben una atribución de commit sin evidencia de árbol alcanzable.

**Estado de aprobación:** los dos defectos tratados están corregidos y las validaciones disponibles pasan. Hardware físico y GitHub en vivo permanecen NOT TESTED/BLOCKED; Slither/Mythril/Anvil ya se reprodujeron localmente con los límites informados. Este resultado no autoriza Amoy ni la siguiente fase; queda pendiente de revisión humana.

## Regresión de completitud por valor y validación EVM

Se corrigió la inicialización global de `ancestryComplete`: solo la falta de padres en la ascendencia del valor analizado puede invalidar su primera introducción. Nueva regresión: un huérfano desconectado no contamina un valor en una raíz completa. Resultado: `npm run test:history-audit` 14/14, `npm run typecheck` exit 0, `npm test` 236/236 en 28 suites, `forge build` exit 0 y `forge test` 17/17. El scanner completo se volvió a ejecutar: 25 commits, 590 objetos, 375 blobs de texto, 7.977.217 bytes, 19 blobs inalcanzables; 0 secretos confirmados, 0 candidatos hex sin clasificar, 2 credential literals en REVIEW (exit 1). No hay push.
