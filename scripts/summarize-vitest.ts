/**
 * Condenses vitest's JSON reporter output (.vitest-raw.json) into evidence/reports/vitest-results.json:
 * one record per test (file, name, status, duration), with repo-relative paths only (no user/home paths).
 * Usage: npm run test:report
 */
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { relative, resolve } from "node:path";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const raw = JSON.parse(readFileSync(resolve(ROOT, ".vitest-raw.json"), "utf8"));
const rel = (p: string) => relative(ROOT, p).replace(/\\/g, "/");

const tests = (raw.testResults as any[]).flatMap((f) =>
  (f.assertionResults as any[]).map((a) => ({
    file: rel(f.name),
    name: a.fullName as string,
    status: (a.status === "passed" ? "PASS" : a.status === "failed" ? "FAIL" : "NOT TESTED") as "PASS" | "FAIL" | "NOT TESTED",
    duration_ms: Math.round(a.duration ?? 0),
  })),
);
const files = [...new Set(tests.map((t) => t.file))].sort();
let commit: string | null = null, dirty: boolean | null = null;
try {
  commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
  dirty = execFileSync("git", ["status", "--porcelain"], { cwd: ROOT, encoding: "utf8" }).trim().length > 0;
} catch { /* not a git checkout */ }

const out = {
  project: "CryptLotto Custody Lab",
  kind: "vitest-results",
  command: "npx vitest run --reporter=json (via npm run test:report)",
  generated_at: new Date().toISOString(),
  git_commit: commit,
  git_dirty: dirty,
  node: process.version,
  totals: {
    files: files.length,
    tests: tests.length,
    PASS: tests.filter((t) => t.status === "PASS").length,
    FAIL: tests.filter((t) => t.status === "FAIL").length,
    "NOT TESTED": tests.filter((t) => t.status === "NOT TESTED").length,
  },
  per_file: files.map((f) => ({
    file: f,
    tests: tests.filter((t) => t.file === f).length,
    PASS: tests.filter((t) => t.file === f && t.status === "PASS").length,
    FAIL: tests.filter((t) => t.file === f && t.status === "FAIL").length,
  })),
  tests,
};
writeFileSync(resolve(ROOT, "evidence/reports/vitest-results.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out.totals));
process.exit(out.totals.FAIL > 0 ? 1 : 0);
