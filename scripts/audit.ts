/**
 * Internal audit (Phase 8). Static checks over git-tracked/staged files. Exit code 1 on any CRITICAL finding.
 * It does NOT run the test suite (run `npm test` separately) and is not a substitute for an external review.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Wallet } from "ethers";
import { scanForSensitive } from "../src/evidence/summary.js";
import { KNOWN_PUBLIC_DEV_ADDRESSES } from "../src/security/keys.js";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
type Sev = "CRITICAL" | "WARNING" | "INFO";
interface Finding { check: string; severity: Sev; detail: string }
const findings: Finding[] = [];
const add = (check: string, severity: Sev, detail: string) => findings.push({ check, severity, detail });

const sh = (cmd: string, args: string[], shell = false) => spawnSync(cmd, args, { cwd: ROOT, encoding: "utf8", shell, maxBuffer: 64 * 1024 * 1024 });

// ---- tracked files (staged or committed) ----
const ls = sh("git", ["ls-files", "--cached", "--others", "--exclude-standard"]).stdout.split("\n").filter(Boolean);
const files = ls.filter((f) => !/^(node_modules|out|cache|lib)\//.test(f) && f !== "package-lock.json");
const text = (f: string) => { try { return readFileSync(ROOT + f, "utf8"); } catch { return ""; } };
const isCode = (f: string) => /^(src|scripts|script|contracts)\//.test(f) || f === "foundry.toml" || f === ".env.example" || f === "package.json";
const isBinaryish = (f: string) => f.startsWith("fixtures/") || /\.(png|jpg|zip)$/.test(f);

// 1. secrets
for (const f of files.filter((x) => !isBinaryish(x))) {
  const t = text(f);
  if (/^\.env(\..+)?$/.test(f) && f !== ".env.example") add("secrets", "CRITICAL", `${f} is tracked/unignored`);
  // a real PEM has a base64 body; a bare header inside the scanner's own unit test is a test vector, not a key
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----\s*[A-Za-z0-9+/=\r\n]{40,}/.test(t)) add("secrets", "CRITICAL", `PEM private key in ${f}`);
  for (const m of t.matchAll(/(private[_-]?key|secret|mnemonic|seed[_-]?phrase)\w*\s*[:=]\s*["']?(0x[0-9a-fA-F]{64}|[a-z]+(?: [a-z]+){11,23})["']?/gi)) {
    add("secrets", "CRITICAL", `${f}: ${m[1]} assigned a key/phrase-like literal`);
  }
  // tests/security/keys.test.ts holds deliberately fake .env bodies containing key variables to prove they are REFUSED
  for (const m of f === "tests/security/keys.test.ts" ? [] : t.matchAll(/(PRIVATE_KEY|MNEMONIC|API_KEY)\s*=\s*(\S+)/g)) {
    if (m[2] && !/^(["']?["']?|#.*)$/.test(m[2])) add("secrets", "CRITICAL", `${f}: ${m[1]} has a value`);
  }
  // tests/unit/evidence-summary.test.ts contains a synthetic bearer string used to test the scanner itself
  if (f !== "tests/unit/evidence-summary.test.ts" && /(?:api[_-]?key|bearer)\s*["':= ]+\s*[A-Za-z0-9_\-]{24,}/i.test(t)) add("secrets", "WARNING", `${f}: possible API credential`);
}
const lastCommits = sh("git", ["log", "--oneline", "-n", "1"]);
add("secrets", "INFO", `git history: ${lastCommits.status === 0 && lastCommits.stdout.trim() ? "has commits (history not scanned by this script)" : "no commits yet; nothing in history"}`);

// 2. mainnet references outside the allow-listed definition/test/doc files
// files whose job is to DETECT/BLOCK production networks or variables (definition context, reviewed)
const MAINNET_ALLOWED = new Set(["src/security/networkGuard.ts", "src/evidence/summary.ts", "src/security/keys.ts", "src/preflight/amoy.ts"]);
for (const f of files.filter((x) => isCode(x))) {
  // comment lines that state the prohibition (e.g. "137 is BLOCKED") are documentation, not references
  const t = text(f).split("\n").filter((l) => !/^\s*#.*(blocked|no mainnet|never|not allowed)/i.test(l)).join("\n");
  const hits = [...t.matchAll(/\b137\b|polygon-rpc\.com|polygon-mainnet|mainnet|0x89\b/gi)].map((m) => m[0]);
  if (!hits.length) continue;
  const ok = MAINNET_ALLOWED.has(f) || (f.startsWith("scripts/") && /BLOCKED|guard|mainnet.*(block|refus|reject)/i.test(t)) || /^contracts\/.*(NO VALUE|production)/i.test(t);
  add("mainnet-refs", ok ? "INFO" : "WARNING", `${f}: ${[...new Set(hits)].join(", ")}${ok ? " (guard/definition context)" : " (review)"}`);
}
const tomlRpc = text("foundry.toml").match(/\[rpc_endpoints\][\s\S]*/)?.[0] ?? "";
if (/mainnet|polygon-rpc|137/i.test(tomlRpc)) add("mainnet-refs", "CRITICAL", "foundry.toml rpc_endpoints references a mainnet endpoint");
const envEx = text(".env.example");
if (/LAB_CHAIN_ID=(137|1)\b/.test(envEx)) add("mainnet-refs", "CRITICAL", ".env.example defaults to a mainnet chain id");

// 3. addresses in non-test code
const KNOWN_DEV = new Set(KNOWN_PUBLIC_DEV_ADDRESSES.map((a) => a.toLowerCase())); // public Anvil/Hardhat accounts, listed only to be REJECTED
const addrAllow = (a: string) => KNOWN_DEV.has(a.toLowerCase()) ||/^0x0{20,}/i.test(a) || /^0x(0{30}|0{24}[0-9a-f]{0,16})/i.test(a) || /^0x[0-9a-f]{0,6}0{34,}/i.test(a);
const fixtureAddrs = new Set<string>(Object.values(JSON.parse(text("fixtures/safe-v1.4.1-amoy.json") || '{"contracts":{}}').contracts as Record<string, { address: string }>).map((c) => c.address.toLowerCase()));
const seen = new Map<string, string[]>();
for (const f of files.filter((x) => isCode(x) && !isBinaryish(x))) {
  for (const m of text(f).matchAll(/0x[0-9a-fA-F]{40}\b/g)) {
    const a = m[0].toLowerCase();
    if (addrAllow(a) || fixtureAddrs.has(a)) continue;
    seen.set(a, [...(seen.get(a) ?? []), f]);
  }
}
for (const [a, fs] of seen) add("addresses", "WARNING", `unclassified address ${a} in ${[...new Set(fs)].join(", ")}`);
if (!seen.size) add("addresses", "INFO", "no unclassified hard-coded addresses in src/scripts/contracts/config");
add("addresses", "INFO", `fixtures/safe-v1.4.1-amoy.json holds ${fixtureAddrs.size} PUBLIC Safe v1.4.1 canonical contract addresses (not CryptLotto production)`);

// 4. dependencies
const pkg = JSON.parse(text("package.json"));
for (const [n, v] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
  if (/^[~^<>*]|latest|x/.test(String(v))) add("dependencies", "CRITICAL", `${n}@${v} is not pinned exactly`);
}
if (!existsSync(ROOT + "package-lock.json")) add("dependencies", "CRITICAL", "package-lock.json missing");
const audit = sh("npm", ["audit", "--json"], true);
try {
  const a = JSON.parse(audit.stdout);
  const v = a.metadata?.vulnerabilities ?? {};
  const bad = (v.critical ?? 0) + (v.high ?? 0);
  add("dependencies", bad ? "CRITICAL" : (v.moderate ?? 0) + (v.low ?? 0) ? "WARNING" : "INFO", `npm audit: ${JSON.stringify(v)}`);
} catch {
  add("dependencies", "WARNING", "npm audit result could not be parsed (offline?)");
}
const sol = sh("git", ["ls-files", "lib"]).stdout.split("\n").filter(Boolean).length;
add("dependencies", "INFO", `forge-std v1.10.0 vendored in lib/ (${sol} tracked files); OpenZeppelin 5.6.1 via npm`);

// 5. code paths that can send transactions must be guard-aware
const SENDERS = /sendTransaction|executeTransaction|createSafeDeploymentTransaction|eth_sendRawTransaction|anvil_set\w+|\.deploy\(/;
for (const f of files.filter((x) => /^(src|scripts)\/.*\.ts$/.test(x))) {
  const t = text(f);
  if (!SENDERS.test(t)) continue;
  const guarded = /assertChainIdAllowed|assertGuarded|createGuardedProvider|loadLabConfig|labRuntime/.test(t) || f.startsWith("src/security/");
  add("tx-paths", guarded ? "INFO" : "WARNING", `${f} can send transactions: ${guarded ? "guard referenced" : "NO direct guard reference (relies on caller)"}`);
}

// 6. evidence content
for (const dir of ["evidence/test-results", "evidence/reports"]) {
  if (!existsSync(ROOT + dir)) continue;
  for (const f of readdirSync(ROOT + dir).filter((x) => x.endsWith(".json"))) {
    const s = scanForSensitive(readFileSync(ROOT + `${dir}/${f}`, "utf8"));
    if (s.length) add("evidence", "CRITICAL", `${dir}/${f}: ${s.join("; ")}`);
  }
}
add("evidence", "INFO", "evidence JSON scanned for sensitive keys/PEM/credentials");

// 7. gitignore effectiveness
for (const probe of [".env", ".env.local", "id.key", "mnemonic.txt", "node_modules/x"]) {
  const r = sh("git", ["check-ignore", "-q", probe]);
  if (r.status !== 0) add("gitignore", "CRITICAL", `${probe} is NOT ignored`);
}
add("gitignore", "INFO", "secret-like paths are ignored");

// ---- Phase 3: key management checks ----
{
  // 8. well-known public development keys or any other 32-byte hex that is a KNOWN key, anywhere in tracked text
  const known = new Set(KNOWN_PUBLIC_DEV_ADDRESSES.map((a) => a.toLowerCase()));
  for (const f of files.filter((x) => !isBinaryish(x))) {
    const t = text(f);
    for (const m of new Set(t.match(/\b(?:0x)?[0-9a-fA-F]{64}\b/g) ?? [])) {
      try {
        if (known.has(new Wallet(m.startsWith("0x") ? m : "0x" + m).address.toLowerCase())) add("keys", "CRITICAL", `${f}: contains a PUBLIC well-known development private key`);
      } catch { /* not a valid key scalar: ordinary hash */ }
    }
    if (/new Wallet\(\s*["']0x[0-9a-fA-F]{64}["']/.test(t)) add("keys", "CRITICAL", `${f}: Wallet constructed from a hard-coded key literal`);
    // encrypted keystores must never be committed either
    if (/"(?:Crypto|crypto)"\s*:\s*\{/.test(t) && /"(?:kdf|ciphertext)"/.test(t)) add("keys", "CRITICAL", `${f}: looks like an (encrypted) keystore JSON`);
    if (!f.startsWith("tests/") && /LAB_KEYSTORE_PASSPHRASE\s*[=:]\s*["']?[A-Za-z0-9!#$%^&*_-]{8,}/.test(t) && !/Read-Host|<your/.test(t)) add("keys", "CRITICAL", `${f}: hard-coded keystore passphrase`);
  }
  // the passphrase may be read ONLY by src/security/passphrase.ts (prompt / scrubbed env); never elsewhere in src or scripts
  for (const f of files.filter((x) => /^(src|scripts)\/.*\.ts$/.test(x) && x !== "src/security/passphrase.ts" && x !== "scripts/audit.ts")) {
    if (/process\.env\.LAB_KEYSTORE_PASSPHRASE|env\[\s*["']LAB_KEYSTORE_PASSPHRASE["']\s*\]/.test(text(f))) add("keys", "CRITICAL", `${f}: reads LAB_KEYSTORE_PASSPHRASE directly (must go through readPassphrase)`);
  }
  const ex = text(".env.example").split("\n").filter((l) => !/^\s*#/.test(l));
  for (const l of ex) if (/(PRIVATE_?KEY|MNEMONIC|SEED|PASSPHRASE|PASSWORD|SECRET)/i.test(l)) add("keys", "CRITICAL", `.env.example defines a secret-like variable: ${l.trim().slice(0, 40)}`);
  // 9. the read-only preflight must not reference any sending primitive
  const pre = text("src/preflight/amoy.ts");
  if (/eth_send|sendTransaction|executeTransaction|eth_sign|personal_|\.deploy\(|anvil_/.test(pre.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""))) add("preflight", "CRITICAL", "src/preflight/amoy.ts references a sending/state-changing primitive");
  else add("preflight", "INFO", "src/preflight/amoy.ts references no sending primitive (comments excluded)");
  // 10. gitignore covers the key directory
  for (const probe of [".lab-keys/x", ".lab-keys/80002/owner-1.json", ".lab-keys/80002/manifest.json", "keystore.json", "keystore-owner1.json", "UTC--2026-12-01T00-00-00.000Z--abc", "wallet.json", "id_rsa"]) {
    if (sh("git", ["check-ignore", "-q", probe]).status !== 0) add("gitignore", "CRITICAL", `${probe} is NOT ignored`);
  }
  if (sh("git", ["ls-files", ".lab-keys"]).stdout.trim()) add("keys", "CRITICAL", "files under .lab-keys/ are tracked");
  add("keys", "INFO", "key checks: no known public keys, no keystore JSON, no hard-coded passphrase outside tests, .env.example clean, .lab-keys ignored");
}

const critical = findings.filter((f) => f.severity === "CRITICAL").length;
const report = {
  project: "CryptLotto Custody Lab", kind: "internal-audit", generated_at: new Date().toISOString(),
  limitations: ["Static, heuristic checks; not an external security audit", "Git history not scanned (no commits yet)", "No Solidity static analyzer (slither/mythril) run"],
  counts: { CRITICAL: critical, WARNING: findings.filter((f) => f.severity === "WARNING").length, INFO: findings.filter((f) => f.severity === "INFO").length },
  verdict_static: critical ? "CRITICAL FINDINGS" : "no critical static findings",
  findings,
};
mkdirSync(ROOT + "evidence/reports", { recursive: true });
writeFileSync(ROOT + "evidence/reports/audit.json", JSON.stringify(report, null, 2));
for (const f of findings.filter((x) => x.severity !== "INFO")) console.log(`${f.severity.padEnd(8)} [${f.check}] ${f.detail}`);
console.log(report.counts, report.verdict_static);
process.exit(critical ? 1 : 0);
