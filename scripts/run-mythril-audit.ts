/** Reproducible, offline Mythril analysis over locally compiled runtime bytecode. */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { assessMythrilExecution } from "../src/security/mythrilExecution.js";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const IMAGE = "mythril/myth:latest";
const EXPECTED_IMAGE_ID = "sha256:49e11758e359d0b410f648df5bbcba28a52e091a78e4772b5c02b9043666b4ff";
const CONTRACTS = ["TestToken", "TestBatch", "MockModule", "MockGuard", "DelegateWriter"] as const;
const timeoutRaw = process.env.MYTHRIL_EXECUTION_TIMEOUT_SECONDS;
const LIMIT_SECONDS = timeoutRaw === undefined ? 150 : Number(timeoutRaw);
if (!Number.isSafeInteger(LIMIT_SECONDS) || LIMIT_SECONDS < 30 || LIMIT_SECONDS > 600) {
  throw new Error("MYTHRIL_EXECUTION_TIMEOUT_SECONDS must be a whole number from 30 through 600");
}
const depthRaw = process.env.MYTHRIL_MAX_DEPTH;
const MAX_DEPTH = depthRaw === undefined ? 24 : Number(depthRaw);
if (!Number.isSafeInteger(MAX_DEPTH) || MAX_DEPTH < 4 || MAX_DEPTH > 128) {
  throw new Error("MYTHRIL_MAX_DEPTH must be a whole number from 4 through 128");
}
const OUTPUT = resolve(ROOT, "evidence/reports/mythril-findings.json");

type MythIssue = { swc_id?: string; severity?: string; title?: string; function?: string };
type ContractReport = {
  runtime_bytes: number;
  exit_code: number | null;
  seconds: number;
  reached_execution_timeout: boolean;
  timeout_basis: "PROCESS_TIMEOUT" | "MYTHRIL_TIMEOUT_MESSAGE" | "ELAPSED_LIMIT" | null;
  json_valid: boolean;
  success: boolean;
  error: string | null;
  issues: MythIssue[];
};

const docker = (args: string[], timeout = 30_000) => spawnSync("docker", args, {
  cwd: ROOT, encoding: "utf8", timeout, maxBuffer: 16 * 1024 * 1024, windowsHide: true,
});

const image = docker(["image", "inspect", IMAGE, "--format", "{{.Id}}"]);
if (image.status !== 0 || image.stdout.trim() !== EXPECTED_IMAGE_ID) {
  throw new Error("Expected pinned Mythril image is not available locally; refusing to pull or run a different image");
}
const version = docker(["run", "--rm", "--pull=never", "--network", "none", IMAGE, "version"]);
if (version.status !== 0 || !version.stdout.includes("v0.24.8")) {
  throw new Error("Local Mythril image version check failed; analysis aborted");
}

const tempRoot = resolve(tmpdir());
const tempDir = resolve(mkdtempSync(join(tempRoot, "cryptlotto-mythril-")));
if (!tempDir.startsWith(`${tempRoot}${sep}`) || !basename(tempDir).startsWith("cryptlotto-mythril-")) {
  throw new Error("Temporary Mythril input directory escaped its expected temp root; refusing to continue");
}
const results: Record<string, ContractReport> = {};
try {
  for (const name of CONTRACTS) {
    const artifactPath = resolve(ROOT, `out/${name}.sol/${name}.json`);
    const artifact = JSON.parse(readFileSync(artifactPath, "utf8")) as { deployedBytecode?: { object?: string } };
    const bytecode = artifact.deployedBytecode?.object?.replace(/^0x/, "") ?? "";
    if (!/^[0-9a-fA-F]+$/.test(bytecode) || bytecode.length % 2 !== 0) {
      throw new Error(`Missing or malformed runtime bytecode for ${name}; run forge build first`);
    }
    const input = join(tempDir, `${name}.runtime.hex`);
    writeFileSync(input, bytecode, { flag: "wx" });
    const started = Date.now();
    const run = docker([
      "run", "--rm", "--pull=never", "--network", "none",
      "--mount", `type=bind,source=${tempDir},target=/w,readonly`,
      IMAGE, "analyze", "--bin-runtime", "-f", `/w/${name}.runtime.hex`,
      "--execution-timeout", String(LIMIT_SECONDS), "--max-depth", String(MAX_DEPTH), "-o", "json",
    ], (LIMIT_SECONDS + 45) * 1000);
    const runError = run.error as NodeJS.ErrnoException | undefined;
    const seconds = Math.round((Date.now() - started) / 1000);
    let parsed: { issues?: MythIssue[]; error?: unknown } | null = null;
    try { parsed = JSON.parse(run.stdout) as { issues?: MythIssue[]; error?: unknown }; } catch { /* recorded below as incomplete */ }
    const toolReportedTimeout = /execution timeout|time limit/i.test(run.stderr + run.stdout);
    const timeoutBasis = runError?.code === "ETIMEDOUT" ? "PROCESS_TIMEOUT"
      : toolReportedTimeout ? "MYTHRIL_TIMEOUT_MESSAGE"
      : seconds >= LIMIT_SECONDS ? "ELAPSED_LIMIT" : null;
    const timedOut = timeoutBasis !== null;
    const assessment = assessMythrilExecution({
      spawnErrorCode: runError?.code ?? null, exitCode: run.status, timedOut,
      parsed: parsed !== null, hasIssuesArray: Array.isArray(parsed?.issues), reportedError: Boolean(parsed?.error),
    });
    results[name] = {
      runtime_bytes: bytecode.length / 2,
      exit_code: run.status,
      seconds,
      reached_execution_timeout: timedOut,
      timeout_basis: timeoutBasis,
      ...assessment,
      issues: Array.isArray(parsed?.issues) ? parsed!.issues! : [],
    };
  }
} finally {
  // The temporary directory is uniquely created by this process and contains runtime bytecode only.
  rmSync(tempDir, { recursive: true, force: true });
}

const allIssues = Object.values(results).flatMap((r) => r.issues);
const wrapperExitCode = Object.values(results).some((r) => !r.success) ? 1 : 0;
const report = {
  generated_at: new Date().toISOString(),
  head: spawnSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).stdout.trim(),
  tool: "Mythril v0.24.8",
  image: IMAGE,
  image_id: EXPECTED_IMAGE_ID,
  container_network: "none",
  image_pull: "never",
  input: "Locally compiled deployed runtime bytecode from Foundry artifacts; temporary inputs removed after run",
  command: `docker run --rm --pull=never --network none --mount <temporary-runtime-dir:ro> mythril/myth:latest analyze --bin-runtime --execution-timeout ${LIMIT_SECONDS} --max-depth ${MAX_DEPTH} -o json`,
  wrapper_exit_code: wrapperExitCode,
  contracts: results,
  summary: {
    contracts: Object.keys(results).length,
    completed: Object.values(results).filter((r) => r.success).length,
    json_valid: Object.values(results).filter((r) => r.json_valid).length,
    timed_out: Object.values(results).filter((r) => r.reached_execution_timeout).length,
    findings: allIssues.length,
    by_severity: Object.fromEntries(["High", "Medium", "Low", "Informational"].map((severity) => [severity, allIssues.filter((i) => i.severity === severity).length])),
  },
  limitations: [
    "Bytecode-only analysis does not model deployment state, Safe context, or environment assumptions.",
    `Contracts reaching ${LIMIT_SECONDS}s are non-exhaustive; absence of findings is not proof of safety.`,
    "Only the five named local lab contracts are analyzed; tests and deployment scripts are outside Mythril's scope.",
  ],
};
writeFileSync(OUTPUT, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ head: report.head, image_id: EXPECTED_IMAGE_ID, network: "none", summary: report.summary, wrapper_exit_code: wrapperExitCode, evidence: OUTPUT }, null, 2));
process.exitCode = wrapperExitCode;
