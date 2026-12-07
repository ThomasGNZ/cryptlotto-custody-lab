# CryptoLotto Custody Lab — estado consolidado

Fecha de revisión: 2026-12-07  
Rama: `master`  
HEAD base: `214eefa2b41428933518ca4f8c5747aa0b968312` (`Refresh secret scan for final remediation state`)  
Estado Git: 17 commits locales por delante de la referencia local `origin/master`; árbol de trabajo modificado y sin commit. El SHA anterior identifica HEAD; las pruebas recientes se ejecutaron sobre el checkout de trabajo, que contiene cambios locales y no equivale a ese commit exacto. No se hizo commit ni push.

## Alcance y veredicto

El repositorio es un laboratorio separado de producción. La arquitectura probada localmente contiene Safe 3/5, owners de software independientes, firmas SafeTx EIP-712, ERC-20 de laboratorio, batch/MultiSend, decoder, política y registro de evidencias. Las operaciones EVM ejecutadas en esta revisión fueron locales (Anvil/Foundry). No se usaron fondos reales, claves productivas, Amoy, Mainnet ni hardware físico.

**Estado: laboratorio local ampliamente automatizado, pero no aprobado para producción ni validado en Amoy.** La última revisión completa de secretos no encontró secretos confirmados ni hallazgos pendientes; los hallazgos candidatos de hash/credencial fueron clasificados con evidencia semántica y reglas de digest exacto. La consulta remota GitHub sigue bloqueada por DNS. Protection Reserve 3/3 no está implementada por falta de especificación aprobada. Hardware físico y TTY manual no se han ejecutado.

## Implementación y pruebas

| Área | Estado verificado | Evidencia / límite |
|---|---|---|
| Matriz CUS-002 | 15 registros catalogados: 13 automated PASS, 2 NOT TESTED (TEST-015 y TEST-018); 0 FAIL. | TEST-001, TEST-002 y TEST-016 no están en el catálogo actual; TEST-019+ no fue proporcionado. No se renumeraron ni se declararon aprobados. 14 entradas requieren hardware, 12 validación manual y 1 aprobación Seguridad/Custodia. |
| Historia Git y procedencia | 17/17 pruebas DAG, triage e integración de veredictos PASS; 25 commits, 627 objetos, 399 blobs textuales analizados | `tests/audit/history-provenance.test.ts`, `evidence/reports/secret-history-scan.json`; padres ausentes relevantes se tratan conservadoramente |
| TypeScript y suite | `npm run typecheck` PASS; `npm test` 236/236 en 28 suites (ejecución más reciente: 488,82 s); suite hardware enfocada 19/19 PASS | La suite usa Anvil local/loopback. No es prueba física |
| Solidity / EVM | `forge build` PASS; `forge test` 19/19 PASS; dos fuzz properties con 256 runs cada una; pruebas Safe/EIP-712 en Anvil local | Foundry 1.10.1. Advertencias de lint de mocks/TestBatch se conservan; warning no fatal del caché local de firmas |
| Guardas y política | Cobertura de fallos de red, firmas alteradas, nonce/dominio, batch, allowance, módulos, guards y DELEGATECALL | Política de aplicación off-chain; Safe no impide por sí mismo un DELEGATECALL firmado por quorum |
| Slither | Reporte 0.11.6; 28 contratos, 102 detectores, 11 resultados declarados: 1 Medium, 7 Low, 1 Info, 2 Optimization | Exit `4294967295` (-1 Windows) conservado. La salida dice que el JSON raw preexistía y no se sobrescribió, así que no prueba un análisis fresco. Slither no está en PATH para repetir ahora. Detalle individual en Phase 3.6; findings preservados |
| Mythril | Ejecución vigente 0.24.8: 5/5 terminaron, 1 Low (TestToken SWC-116), timeout 600 s, profundidad 12 | Local, `--pull=never`, `--network none`; finalización solo dentro de profundidad 12. Búsqueda anterior a profundidad 24 tuvo dos Low (incluye MockModule SWC-107) y dos incompletos; el finding histórico no se considera corregido por no reaparecer en búsqueda acotada |
| Escaneo de secretos | 0 confirmados, 0 candidatos hex sin clasificar, 0 hallazgos en REVIEW; exit 0 / `TRIAGE_COMPLETE` | Cobertura local: 25 commits, 399 blobs, 9.122.394 bytes, 20 rutas eliminadas, 27 blobs inalcanzables. Sin imprimir valores. La consulta GitHub en vivo quedó BLOCKED por DNS; no afirma cobertura de refs remotas actuales |
| Evidencia de hardware | 56/56 NOT TESTED; 0 hardware validado | Los fakes/software signers no cuentan como hardware |

El último escaneo (`evidence/reports/secret-history-scan.json`) resuelve los dos hallazgos de texto anteriores por coincidencia exacta de SHA-256 completo con un fixture efímero de prueba, limitado a rutas de test y artefactos de diff/unreachable; cualquier aparición adicional fuera de esas rutas queda en REVIEW. Los hashes de imagen Mythril y los identificadores Slither se clasifican únicamente cuando su campo y estructura JSON demuestran su función. La escanificación cubre refs y objetos del repositorio local; el estado actual de GitHub sigue sin verificarse por DNS.

## Hallazgos y límites de seguridad

- **DELEGATECALL:** el Safe permite operaciones `DELEGATECALL` autorizadas por quorum. El decoder/policy las bloquea por defecto y restringe destinos permitidos, pero es control off-chain; se necesita un Guard correctamente configurado para una barrera on-chain. El mock `DelegateWriter` demuestra la corrupción del slot singleton en un Safe descartable.
- **Batch:** MultiSend ejecuta atómicamente; `TestBatch.independentTransfers` puede reportar éxito del Safe aunque operaciones internas individuales fallen. Los bucles no tienen límite en el contrato de laboratorio; el motor de políticas limita MultiSend a 25 llamadas, lo que no limita llamadas directas al helper. El lint `require-revert-in-loop` corresponde al modo atómico, que revierte en la primera operación fallida. Contratos de laboratorio, no aptos para producción.
- **Allowances:** policy bloquea grants por defecto, detecta permisos ilimitados y admite topes configurables; las pruebas locales cubren consumo, exceso y revocación. La aprobación de una allowance sigue siendo una operación administrativa sensible.
- **Módulos/guards:** el decoder y la policy bloquean `enableModule`, `setGuard`, `setModuleGuard` y `setFallbackHandler` por defecto. Un módulo habilitado ejecuta fuera del quórum y puede eludir el guard de transacciones owner; instalación y ciclo de vida requieren control de gobernanza separado.
- **Slither:** los findings no se han silenciado. La justificación y el alcance por hallazgo están en `evidence/reports/slither-findings.json`. Los loops de `TestBatch` pueden agotar gas con lotes grandes; la política off-chain no sustituye un límite on-chain cuando se evalúe un contrato reutilizable.
- **Custodia incompleta:** Treasury Safe 3/5 tiene cobertura local; Protection Reserve 3/3 sigue **NOT IMPLEMENTED / BLOCKED** hasta definir owners, funciones, límites, relación con Treasury y recuperación. No se inventa esa política.
- **Hardware:** los adaptadores están desacoplados y verifican la firma contra `expectedAddress`; la matriz sigue sin pruebas físicas. La guía actualiza la procedencia de SDK: Ledger migra de `hw-app-eth` a DMK y Clear Signing EIP-712 depende de metadata; Keystone requiere integración UR/QR y verificación de firma; Trezor requiere fijar y compilar tipos de Connect antes de integrar. Nada prueba el texto que realmente muestra cada pantalla.

## Bloqueos y pruebas pendientes

1. El remoto actual de GitHub no pudo consultarse por DNS. `origin/master` solo es una referencia local de seguimiento; revalidar refs remotas cuando vuelva la conectividad.
2. Ejecutar el procedimiento Windows TTY real para crear el keystore, introducir passphrase oculta, recuperar owners y repetir tras reiniciar el proceso.
3. Adquirir los dispositivos previstos y completar pruebas por modelo/firmware; no hay aprobación física.
4. Obtener respuesta y aprobación para las decisiones enumeradas en [Protection Reserve 3/3](PROTECTION_RESERVE_DECISIONS.md) antes de codificar política.
5. Fuzzing e invariantes adicionales, verificación formal, auditoría externa y validación Amoy están pendientes. Amoy no se ejecutó y requiere autorización expresa posterior.

## Recomendación de siguiente etapa

Mantener el laboratorio en validación local. Cerrar primero la revisión manual de los dos hallazgos históricos, la prueba TTY y la especificación Protection Reserve. Después, someter el diseño de ejecución Amoy a revisión explícita; esta documentación no autoriza conexión, financiación, despliegue ni envío de transacciones.

## Fuentes de estado

- [Informe Phase 3.6](PHASE_3_6_AUDIT_REPORT.md)
- [Informe de historial de secretos](SECRET_HISTORY_AUDIT.md)
- [Matriz de trazabilidad CUS-002](TEST_TRACEABILITY_MATRIX.md)
- [Compatibilidad hardware](HARDWARE_COMPATIBILITY.md)
- [Diseño del arnés Amoy](AMOY_HARNESS_DESIGN.md)
- Evidencias JSON bajo `evidence/reports/` (cada una tiene un alcance y snapshot declarados).
- [Auditoría Phase 3.6 y revalidación](PHASE_3_6_AUDIT_REPORT.md), incluyendo Mythril y los límites de evidencia Slither.
