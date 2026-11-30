import "dotenv/config";
import { readFileSync } from "node:fs";
import { loadLabConfig, createGuardedProvider, NetworkGuardError } from "../src/security/networkGuard.js";

type Check = { name: string; ok: boolean; detail: string };
const checks: Check[] = [];
const add = (name: string, ok: boolean, detail: string) => checks.push({ name, ok, detail });

const major = Number(process.versions.node.split(".")[0]);
add("node>=20", major >= 20, process.version);

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const unpinned = Object.entries({ ...pkg.dependencies, ...pkg.devDependencies }).filter(([, v]) =>
  /^[~^<>*]|latest/.test(String(v)),
);
add("dependencies pinned exactly", unpinned.length === 0, unpinned.map(([k]) => k).join(",") || "all exact");

try {
  const cfg = loadLabConfig();
  add("config network allowed", true, `${cfg.networkName} chainId=${cfg.chainId}`);
  try {
    const provider = await createGuardedProvider(cfg);
    const bn = await provider.getBlockNumber();
    add("RPC reachable + chainId verified", true, `block ${bn}`);
  } catch (e) {
    const blocked = e instanceof NetworkGuardError;
    add("RPC reachable + chainId verified", false, `${blocked ? "GUARD: " : ""}${(e as Error).message.slice(0, 160)}`);
  }
} catch (e) {
  add("config network allowed", false, (e as Error).message);
}

for (const c of checks) console.log(`${c.ok ? "OK  " : "FAIL"} ${c.name} - ${c.detail}`);
process.exit(checks.every((c) => c.ok) ? 0 : 1);
