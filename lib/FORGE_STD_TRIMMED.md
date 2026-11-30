# forge-std vendoring note

`lib/forge-std` is foundry-rs/forge-std **v1.10.0**, installed with `forge install --no-git`.
The upstream `test/` directory was removed on 2026-11-30 because forge-std's own tests embed the publicly known
Anvil/Hardhat default private key, which trips secret scanners and is not needed to build this lab (only `src/` is used).
Nothing else was modified. To restore the pristine copy: `forge install --no-git foundry-rs/forge-std@v1.10.0`.
