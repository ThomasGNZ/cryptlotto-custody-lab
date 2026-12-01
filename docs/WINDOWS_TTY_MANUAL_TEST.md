# Prueba manual guiada: terminal real de Windows (TTY)

**Estado: NOT TESTED.** Esta prueba solo puede hacerla una persona en una terminal real de Windows; este entorno de automatización no tiene un TTY real. Hasta que **tú** la ejecutes y registres lo que ves, figura como NOT TESTED y **no se declara PASS** (el estado se calcula a partir de tus observaciones y `npm run manual:tty:check` rechaza un PASS escrito a mano).

**Qué demuestra:** que el prompt de passphrase no muestra lo que escribes, que la doble entrada se exige, que los 5 owners se recuperan y que siguen recuperándose tras reiniciar el proceso. **Qué no demuestra:** nada sobre hardware wallets ni sobre Amoy (no usa red).

## Antes de empezar
- Abre **PowerShell en Windows Terminal o conhost** (no desde este asistente ni desde un editor con terminal integrada que no sea un TTY real).
- Usa una passphrase **desechable solo para esta prueba** (≥ 16 caracteres, 3 clases de caracteres; por ejemplo generada por tu gestor de contraseñas). No la reutilices en ninguna otra parte.
- Directorio de claves de prueba: `.lab-keys/manual-tty-test` (ignorado por git). Se borra al final.
- Trabaja en la raíz del repositorio con `npm ci` hecho.

## Pasos (los mismos que hay en `evidence/manual/windows-tty-manual-test.json`)
| Paso | Qué haces | Qué debes ver |
|---|---|---|
| S1 | `Get-ChildItem Env: \| Where-Object Name -match 'KEY\|SECRET\|MNEMONIC\|SEED\|PASSPHRASE\|^LAB_'` | Sin salida (entorno limpio) |
| S2 | `npm run keygen -- --network 80002 --dir .lab-keys/manual-tty-test` y escribe la passphrase | Aparece `New keystore passphrase:` y **lo que escribes no se muestra** |
| S3 | Repite la misma passphrase en `Repeat passphrase:` | El segundo prompt tampoco muestra nada; al final solo se imprimen **direcciones** (deployer + 5 owners) |
| S4 | Borra la carpeta y repite `keygen` escribiendo un texto **distinto** en la repetición | Error "the two passphrase entries do not match"; no se crea `manifest.json` |
| S5 | `keygen` con una passphrase débil (`short`) | Rechazada; no se crea nada |
| S6 | Recrea el keystore (como S2/S3) y busca la passphrase en los archivos: `Select-String -Path .\.lab-keys\manual-tty-test\* -Pattern '<tu passphrase de prueba>' -SimpleMatch` | **Sin coincidencias** |
| S7 | `$env:LAB_CHAIN_ID='80002'; $env:LAB_RPC_URL='https://polygon-amoy-bor-rpc.publicnode.com'; $env:LAB_KEYSTORE_DIR='.lab-keys/manual-tty-test'; $env:LAB_DEPLOYER_ADDRESS_ACK='<dirección del deployer impresa por keygen>'; npm run owners:recovery` y escribe la passphrase | Prompt oculto; sale con **código 2** ("NOT TESTED: no Safe address given", **no se hace ninguna llamada de red**); en el informe más reciente `evidence/reports/owners-recovery-80002-*.json`, `recovered_owner_addresses` es **igual** a `manifest_owner_addresses` (5 direcciones) y no hay passphrase ni claves |
| S8 | Repite S7 escribiendo una passphrase **incorrecta** | Código 1, estado FAIL, "could not decrypt", sin eco de lo escrito |
| S9 | **Cierra la ventana de la terminal por completo**, abre otra, vuelve a poner las variables y repite S7 con la passphrase correcta | Las **mismas 5 direcciones** tras reiniciar |
| S10 | `Remove-Item -Recurse -Force .lab-keys/manual-tty-test` y `git status` | Carpeta borrada; `git status` sin archivos de claves |

## Registrar el resultado
1. Edita `evidence/manual/windows-tty-manual-test.json`: rellena `operator`, `executed_on` (UTC), `environment` (SO, terminal, PowerShell, Node) y pon `observed` a `"yes"` o `"no"` en **cada** paso, con notas si algo no coincide.
2. Pon en `attestation` exactamente: `I performed every step myself on a real Windows terminal and recorded what I saw`
3. Ejecuta `npm run manual:tty:check`. Salidas: **0 = PASS**, **1 = FAIL o registro incoherente**, **2 = NOT TESTED** (faltan pasos o datos).
4. No edites `status` a mano: se calcula. Si un paso sale "no", el resultado es **FAIL** y hay un defecto que corregir (avísame con las notas).
5. No pegues la passphrase en ningún informe ni nota.
