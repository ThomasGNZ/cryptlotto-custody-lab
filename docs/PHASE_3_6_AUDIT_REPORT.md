# Fase 3.6 — auditoría reproducible y cierre de hallazgos

Fecha: 2026-12-01 · Fase publicada en `645f6f9d025c7f9574b51582704d53fb8adac9fe`. Este informe registra el triage post-commit sobre ese HEAD; el triage/documentación actuales son cambios posteriores aún no commiteados.

Estados: **VERIFIED** = reproducido en esta fase; **REPORTED** = evidencia previa o afirmación documental; **NOT TESTED** = no ejecutado; **BLOCKED** = impedimento concreto.

## Resumen

- **VERIFIED:** `npm run typecheck` pasa después de los cambios de Fase 3.6.
- **VERIFIED:** el escáner post-commit leyó los objetos locales y clasifica individualmente los 135 candidatos HEX. Evidencia en `evidence/reports/secret-history-scan.json`, ligada al SHA completo `645f6f9d025c7f9574b51582704d53fb8adac9fe`; `head_commit_in_all_refs: true` y referencia local `refs/remotes/origin/master` incluida.
- **VERIFIED:** triage: 85 hashes SHA-256 de evidencia; 14 hashes de transacción/bloque en fixture de broadcast Anvil; 1 topic de evento; 32 hashes de bytecode Safe públicos; 1 constante `CONSOLE_ADDR` de forge-std; 2 valores públicos del test CREATE2 (salt/initcode hash). 0 candidatos `REVIEW_REQUIRED`, 0 secretos confirmados.
- **BLOCKED:** `git ls-remote` no resolvió GitHub. `remote_refs` en vivo está vacío por falta de conexión; la ref local de seguimiento sí apunta a `645f6f9`. No se comprobó una referencia remota más reciente.
- **BLOCKED:** Slither no está instalado (`python` no importa `slither`, ni existe comando `slither`). Docker no puede conectarse a `dockerDesktopLinuxEngine`; no pude ejecutar un binario Slither ni recuperar el proceso que produjo el código 127 histórico. Se añadió un wrapper que conserva la salida y los códigos, pero su ejecución queda pendiente de disponer de Slither.
- **BLOCKED:** pruebas Safe 3/5: Vitest inició, pero el setup falló porque `anvil` no está instalado/disponible en `~/.foundry/bin`. No se intentó ningún RPC público ni se desplegó en Amoy.
- **BLOCKED:** Mythril: Docker daemon inaccesible; no se pudo probar un timeout mayor.
- **NOT TESTED:** no se ejecutaron despliegues, pruebas que escriban en una cadena ni hardware físico.

## Slither y código 127

**REPORTED (fase anterior):** 11 resultados: 1 Medium, 7 Low, 1 informativo, 2 de optimización; el Medium se justificó como falso positivo. El JSON previo enumera los 11, pero no conserva stdout/stderr ni códigos de proceso.

**VERIFIED (diagnóstico de disponibilidad):** este host carece de Slither y el daemon Docker responde `permission denied`. Por tanto, el resultado histórico de 11 y el 127 no se han reproducido.

**Conclusión del 127: BLOCKED / causa histórica indeterminada.** El wrapper nuevo `scripts/run-slither-audit.ts` llama al ejecutable directamente, registra argv, stdout, stderr, error de spawn, código del proceso y código del wrapper, y propaga el código sin forzarlo. Cuando Slither esté instalado, `npm run audit:slither` deja la evidencia en `evidence/reports/slither-execution.json`. Si no se puede iniciar el binario, wrapper y proceso quedan diferenciados (`process_exit_code: null`, `spawn_error` presente, wrapper 127). No se atribuye retroactivamente este comportamiento al 127 antiguo.

## Secret scanner

**VERIFIED:** escaneo local reproducido; 0 blobs binarios o superiores a 2 MiB omitidos. Las claves hex válidas generan ahora `HEX_PRIVATE_KEY_CANDIDATE` y hacen que el escáner termine con código 1 hasta la triage. Esto captura claves sin dirección acompañante, con falsos positivos deliberados en hashes/digests que sean escalares válidos. La evidencia no contiene valores ni huellas completas.

Limitaciones: heurístico; diccionario BIP-39 inglés; objetos locales únicamente; no cubre GitHub, clones/forks, secretos cifrados desconocidos ni bytes omitidos. El inventario usa todos los objetos locales (incluidos blobs inalcanzables disponibles a `cat-file`), y marca los no alcanzables sin ruta conocida. Passphrases y tokens se detectan mediante patrones y contexto, no con garantía de exhaustividad. Nunca imprimir valores de secreto.

## Safe 3/5 y EIP-712

**REPORTED:** los tests existentes cubren cinco owners, threshold exacto 3, las diez combinaciones, comparación con owners on-chain, nonce y firmas EIP-712, además de recuperación entre procesos. La prueba entre procesos incluye un `--execute` local y avance de nonce.

**VERIFIED:** intenté `npx vitest run tests/audit/p9-recovery-independent.test.ts tests/security/owners-recovery.test.ts tests/eip712/safeTx.test.ts`. Vitest no pudo completar el setup: `anvil did not start (is Foundry installed at ~/.foundry/bin?)`; no se ejecutó ningún test. El código de setup espera el binario `~/.foundry/bin/anvil`, que no está disponible en PATH ni en esa ubicación según el diagnóstico. Sin Anvil local no hay validación reproducida esta fase.

Procedimiento al desbloquearse: instalar/activar Foundry local; confirmar que `anvil` escucha solo loopback; ejecutar las tres suites indicadas; comprobar que el caso de recuperación local es el único que envía la transacción de prueba y que cada test que simula Amoy se rechaza antes de red; conservar salida y códigos de salida sin editarlos.

## Mythril

**REPORTED:** v0.24.8 encontró dos Low; TestToken y TestBatch llegaron al timeout de 150 s y no tienen resultado exhaustivo.

**BLOCKED:** no se pudo inspeccionar imagen ni daemon Docker. Aumentar timeout es técnicamente configurable, pero no puedo afirmar su viabilidad o resultado aquí. Mantener la marca `reached_execution_timeout`; reportar duración/timeout por contrato y nunca convertir una terminación por tiempo en análisis completo. Reproducibilidad sugerida: fijar versión e ID/digest de imagen, bytecode/solc hash, profundidad y timeout; comparar resultados con límites crecientes y ejecutar sin red.

## Archivos y estado

Cambios previstos/aplicados: escáner, wrapper Slither y documentos solicitados. Sin push, commit, Amoy ni red pública. Revisar `git status` y diff antes de aprobar cualquier siguiente acción. La siguiente fase no queda autorizada por este informe.
