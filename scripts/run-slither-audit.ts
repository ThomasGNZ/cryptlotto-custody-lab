/** Reproducible Slither wrapper: preserves the child's exit status and records raw stdout/stderr. */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { homedir, tmpdir } from "node:os";
import { REPO_ROOT } from "./lib/runtime.js";

const executable = process.env.SLITHER_BIN ?? "slither";
const displayExecutable = process.env.SLITHER_BIN ? "slither (isolated temp venv)" : "slither (PATH)";
const args = [".", "--filter-paths", "node_modules|lib/|test/|script/", "--json", "evidence/reports/slither-raw.json"];
const result = spawnSync(executable, args, { cwd: REPO_ROOT, encoding: "utf8", windowsHide: true });
const redactLocalPaths = (value: string) => value
  .split(REPO_ROOT).join("<repo>")
  .split(homedir()).join("<user-home>")
  .split(tmpdir()).join("<temporary-directory>");
const report = {
  generated_at: new Date().toISOString(),
  head: spawnSync("git", ["rev-parse", "HEAD"], { cwd: REPO_ROOT, encoding: "utf8" }).stdout.trim(),
  executable: displayExecutable,
  executable_name: basename(executable),
  argv: args,
  command: ["slither", ...args].join(" "),
  stdout: redactLocalPaths(result.stdout ?? ""),
  stderr: redactLocalPaths(result.stderr ?? ""),
  process_exit_code: result.status,
  process_signal: result.signal,
  spawn_error: result.error ? { code: (result.error as NodeJS.ErrnoException).code, message: redactLocalPaths(result.error.message) } : null,
  wrapper_exit_code: result.status ?? 127,
  note: "Wrapper exit is the child exit status; 127 is used only when the executable could not be started (spawn error). Local filesystem paths are redacted.",
};
const out = resolve(REPO_ROOT, "evidence/reports/slither-execution.json");
mkdirSync(resolve(REPO_ROOT, "evidence/reports"), { recursive: true });
writeFileSync(out, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ head: report.head, executable: report.executable, command: report.command, process_exit_code: report.process_exit_code, wrapper_exit_code: report.wrapper_exit_code, spawn_error: report.spawn_error, evidence: "evidence/reports/slither-execution.json" }, null, 2));
process.exitCode = report.wrapper_exit_code;
