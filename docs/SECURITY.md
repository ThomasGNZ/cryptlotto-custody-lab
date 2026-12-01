# Security

Scope: a testnet-only lab. Nothing here approves hardware, custody, governance, financing or legal matters, and production is out of scope.

## Hard rules and how they are enforced
| Rule | Enforcement | Verified by |
|---|---|---|
| Only chains 31337 and 80002; 137 (and anything else) blocked | `src/security/networkGuard.ts` allow-list, fail-closed; config checked before any call; live `eth_chainId` re-checked on connect and before every send-type RPC | `tests/security/networkGuard.test.ts`, `tests/security/rpc-swap.test.ts` (fake RPC that reports 0x89, or switches to 0x89 after connecting: tx never reaches the node) |
| No production-looking RPC | URL patterns rejected (`polygon-rpc.com`, `*mainnet*`, ...); remote RPC must be https | unit tests |
| No mainnet deploy | Foundry scripts revert unless `block.chainid` in {31337, 80002}; the deploy/safe/proposal scripts start in `scripts/lib/runtime.ts` (guard); read-only or offline scripts (`environment-check`, `fetch-safe-bytecode`, `verify-signatures`, report generators) use the guard directly or send nothing | `test/DeployGuard.t.sol`; real run with `LAB_CHAIN_ID=137` aborts |
| Only guarded providers can send | `assertGuarded()` in `src/safe/labSafe.ts` and `localInfra.ts`: a plain provider is refused; send-type RPC methods are matched by pattern (`eth_send*`, `eth_sign*`, `personal_*`, `wallet_*`, bundles/4337) | `tests/audit/p1-guard.test.ts` (G-A..G-F) |
| Local-only helpers | `anvil_setCode`/`anvil_setBalance` helpers refuse any chain but 31337 | code review, audit script |
| No secrets in git | `.gitignore` (`.env*`, keys, seeds, `.lab-keys/`); `.env.example` holds placeholders only; lab keys are ephemeral, in memory | `scripts/audit.ts` (planted-key mutation test flagged it) |
| Evidence never contains secrets | recorder refuses to write if a registered lab key appears; report generator scans for sensitive keys/PEM/credentials and refuses to write | `tests/unit/evidence-summary.test.ts` |
| No real hardware results unless real | hardware matrix entries are NOT TESTED; PASS/FAIL requires complete operator evidence and rejects software/mock descriptions | `tests/hardware/matrix.test.ts` |

## Threats considered
- **Swapped or lying RPC**: guard re-verifies chain id; residual risk: an RPC on an allowed chain can still lie about state (balances, nonces, code). Cross-check critical reads with a second RPC for Amoy runs.
- **Wrong/tampered signatures**: SafeTx digest equals the Safe's own on-chain digest; negative cases (chain, Safe, verifier, primary type, field order, data, nonce, non-owner, bit-flip) are rejected with `GS026` (tests TEST-005/007).
- **Blind signing**: adapters refuse hash-only signing unless explicitly allowed; results are flagged. What each real device displays is unverified (HW checks).
- **Dangerous Safe features** (TEST-010/012): DELEGATECALL can overwrite Safe storage; modules bypass the quorum and the transaction guard; guards can lock a Safe. Mitigation is off-chain policy + review; the lab policy engine is a prototype.
- **Allowances** (TEST-011): unlimited approvals flagged; spender limited to allowance; revocable.
- **Owner loss** (TEST-017): recovery works up to 2 lost owners; with 3 lost there is no on-chain recovery.
- **Supply chain**: exact dependency pins, lockfile, `npm audit` in the audit script. Vendor hardware SDKs are deliberately not installed.

## Secrets handling
Only throwaway keys: generated in memory per run, never written. Amoy runs need `LAB_FUNDER_PRIVATE_KEY` from a gitignored `.env`; it must be a dedicated testnet key. Never put a production key, seed or recovery phrase in this repository or environment.

## Known limitations
- Heuristic static audit only; no Slither/Mythril/Echidna run; not an external audit.
- Mock contracts (`contracts/mocks`, `TestBatch`, `TestToken`) are intentionally unsafe (open mint, delegate writer, bypass module).
- Public bytecode fixture is copied from Amoy; its code hashes are checked locally, not re-fetched each run.
- Nothing has run on Amoy yet.

## Gestión de claves (Fase 3) — arquitectura, justificación y límites
**Alcance: solo claves de laboratorio para testnet. No es un sistema de custodia ni es apto para producción.**

### Arquitectura
| Elemento | Decisión | Por qué |
|---|---|---|
| Almacenamiento | un keystore JSON v3 por clave (scrypt N=2^17, AES-128-CTR, MAC), en `.lab-keys/<chain>/` (ignorado por git, creación exclusiva con modo 0600/0700 en POSIX) | formato estándar de Ethereum, sin dependencias nuevas (ethers), nada en claro en disco |
| Passphrase | **prompt oculto en tiempo de ejecución** (doble entrada al crear); sin terminal (CI, procesos hijos) solo `LAB_KEYSTORE_PASSPHRASE` del entorno del proceso, que se **borra al leerla** (incluso si se rechaza); nunca en `.env`, argumentos ni archivos (un `.env` que la defina se rechaza) | evita que la clave cifrada y su llave convivan en disco |
| Generación | solo `scripts/keygen.ts` con `Wallet.createRandom()`; las claves importadas se rechazan (falta el marcador `testnet-only`) | garantiza que la clave nació para esta testnet y nunca tocó fondos reales |
| Separación dev/producción | el entorno debe estar limpio de `PRIVATE_KEY`, `*_PRIVATE_KEY`, `MNEMONIC`, `SEED_PHRASE`, `PROD*`/`MAINNET*` + `KEY`/`RPC`…; la guarda de red bloquea 137; las 10 claves públicas de Anvil/Hardhat y claves triviales se rechazan | una clave exportada por otro proyecto no puede usarse "por accidente" |
| Deployer | keystore marcado `deployer`, red 80002, ≠ propietarios, y `LAB_DEPLOYER_ADDRESS_ACK` debe coincidir con la dirección financiada (se comprueba antes de usar la passphrase) | evita usar un directorio/keystore equivocado |
| Logs/evidencias | `logSafe`/`main` redactan secretos registrados y URL (solo host); el registrador de evidencias **se niega** a escribir si aparece un secreto registrado; el escáner de informes rechaza claves/PEM/credenciales | exposición accidental |
| Local (31337) | claves efímeras en memoria, nunca persistidas | sin riesgo residual |

### Generar y configurar una clave exclusiva para testnet (PowerShell)
```powershell
# 1) entorno limpio: ninguna variable PRIVATE_KEY/MNEMONIC/PROD* en la sesión
# 2) el programa PIDE la passphrase (oculta, dos veces; >=16 caracteres, mezcla de clases). No la guardes en ningún archivo.
npm run keygen -- --network 80002        # imprime SOLO direcciones; crea .lab-keys/80002/ (1 deployer + 5 propietarios)
# 3) financia SOLO la dirección del deployer con POL de testnet y confírmala:
$env:LAB_DEPLOYER_ADDRESS_ACK = "<dirección del deployer del manifiesto>"
```
No reutilices estas claves en ningún otro sitio. Guarda una copia de seguridad de `.lab-keys/` fuera del repositorio si quieres conservar el Safe de pruebas; perder el keystore o la passphrase deja el Safe de laboratorio sin poder operarse (aceptable: es de prueba).

### Limitaciones (no resueltas)
- **No es un HSM ni un monedero hardware.** Una clave descifrada vive en la memoria del proceso; malware, otro usuario con acceso a la sesión o un volcado de memoria pueden leerla. La passphrase queda en el entorno del proceso y es visible para procesos del mismo usuario.
- La fortaleza real depende de la passphrase: la política es heurística (longitud/clases/placeholders), no mide entropía. scrypt N=2^17 encarece la fuerza bruta pero no protege una passphrase débil.
- En Windows los permisos POSIX (0600) no se aplican; la protección del archivo depende de las ACL del perfil de usuario.
- No hay rotación, revocación, backup gestionado ni separación de funciones entre operadores.
- El marcador `testnet-only` es una barrera contra errores, no una prueba criptográfica de origen: quien controle el disco puede fabricar un keystore con marcador.
- La detección de claves productivas se limita a: patrones de variables, claves públicas conocidas y el bloqueo de red. No puede saber si una clave generada por otros medios tuvo fondos reales (por eso solo se aceptan claves generadas por `keygen`).
- Los propietarios del Safe de laboratorio son claves de software: **no validan hardware**.

### Persistencia y recuperación de los 5 propietarios
Los propietarios viven cifrados en `.lab-keys/<chain>/owner-1..5.json`. Tras reiniciar, `npm run owners:recovery` (con `LAB_SAFE_ADDRESS`) recupera las 5 claves, las compara con el manifiesto público y con los propietarios guardados en el Safe, y firma con **las 10 combinaciones 3-de-5** (off-chain y con `checkNSignatures` del propio Safe; sin enviar transacciones). Escribe un informe **solo con direcciones públicas**. Veredicto: PASS únicamente si todo se cumple; FAIL si algo comprobado es incorrecto (código de salida 1); NOT TESTED si está incompleta (código 2). `--execute` ejecuta una transacción firmada **solo** contra un RPC local.

### Vinculación dispositivo-propietario (hardware)
`src/hardware/ownership.ts`: antes de firmar, el propietario esperado debe figurar en la lista **on-chain** del Safe y el dispositivo debe derivar esa dirección en la ruta indicada; la firma se re-verifica contra el propietario esperado. Un dispositivo que firma coherentemente con la dirección que él mismo informa **no** basta. Probado solo con clientes simulados (los 56 chequeos con dispositivos físicos siguen NOT TESTED).

Limitaciones del motor de políticas: `docs/POLICY_ENGINE.md`.
