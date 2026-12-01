/** Reproducible Slither wrapper: preserves the child's exit status and records raw stdout/stderr. */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { REPO_ROOT } from "./lib/runtime.js";

const executable = process.env.SLITHER_BIN ?? "slither";
const args = [".", "--filter-paths", "node_modules|lib/|test/|script/", "--json", "evidence/reports/slither-raw.json"];
const result = spawnSync(executable, args, { cwd: REPO_ROOT, encoding: "utf8", windowsHide: true });
const report = {
  generated_at: new Date().toISOString(),
  head: spawnSync("git", ["rev-parse", "HEAD"], { cwd: REPO_ROOT, encoding: "utf8" }).stdout.trim(),
  executable,
  argv: args,
  command: [executable, ...args].join(" "),
  stdout: result.stdout ?? "",
  stderr: result.stderr ?? "",
  process_exit_code: result.status,
  process_signal: result.signal,
  spawn_error: result.error ? { code: (result.error as NodeJS.ErrnoException).code, message: result.error.message } : null,
  wrapper_exit_code: result.status ?? 127,
  note: "Wrapper exit is the child exit status; 127 is used only when the executable could not be started (spawn error).",
};
const out = resolve(REPO_ROOT, "evidence/reports/slither-execution.json");
mkdirSync(resolve(REPO_ROOT, "evidence/reports"), { recursive: true });
writeFileSync(out, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ head: report.head, executable, command: report.command, process_exit_code: report.process_exit_code, wrapper_exit_code: report.wrapper_exit_code, spawn_error: report.spawn_error, evidence: out }, null, 2));
process.exitCode = report.wrapper_exit_code;
