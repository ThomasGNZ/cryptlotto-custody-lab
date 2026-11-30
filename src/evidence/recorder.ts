import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { it as vitestIt } from "vitest";
import { execFileSync } from "node:child_process";
import { assertNoSecrets, redactUrls } from "../security/secrets.js";
export { redactUrls };

export type Status = "PASS" | "FAIL" | "BLOCKED" | "NOT TESTED";

export interface CaseResult {
  name: string;
  status: "PASS" | "FAIL";
  error?: string;
  evidence: Record<string, unknown>;
}

export interface TestMeta {
  test_id: string;
  description: string;
  objective: string;
  preconditions: string[];
  input_data: string;
  procedure: string[];
  expected: string;
  network?: string;
  chain_id?: number;
  /** Anything this automated run does NOT establish (hardware, UI, org process...). */
  limitations?: string[];
}

/** Which commit (and whether the tree was dirty) produced a record; stale records from other code are detectable. */
let gitInfo: { git_commit: string | null; git_dirty: boolean | null } | undefined;
export function gitState() {
  if (gitInfo) return gitInfo;
  try {
    const cwd = new URL("../../", import.meta.url);
    const run = (a: string[]) => execFileSync("git", a, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    gitInfo = { git_commit: run(["rev-parse", "HEAD"]), git_dirty: run(["status", "--porcelain"]).length > 0 };
  } catch {
    gitInfo = { git_commit: null, git_dirty: null };
  }
  return gitInfo;
}

const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));

export function softwareVersions() {
  return {
    node: process.version,
    ethers: pkg.dependencies.ethers,
    "safe-protocol-kit": pkg.dependencies["@safe-global/protocol-kit"],
    "safe-contracts": "v1.4.1 (SafeL2)",
    openzeppelin: pkg.devDependencies["@openzeppelin/contracts"],
    solc: "0.8.28",
    foundry: "1.10.1",
  };
}

export const RESULTS_DIR = new URL("../../evidence/test-results/", import.meta.url);

const json = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x), 2);

export function writeRecord(rec: Record<string, unknown>, id: string): void {
  const text = redactUrls(json(rec)); // URLs may embed API keys: keep scheme+host only
  assertNoSecrets(text, `evidence ${id}`);
  mkdirSync(RESULTS_DIR, { recursive: true });
  writeFileSync(new URL(`${id}.json`, RESULTS_DIR), text);
}

/** Records a test that cannot be automated here (never PASS). */
export function recordNotRun(meta: TestMeta, status: "BLOCKED" | "NOT TESTED", reason: string, requires: string[]) {
  writeRecord(
    {
      project: "CryptLotto Custody Lab",
      ...meta,
      status,
      actual: reason,
      requires,
      hardware_device: null,
      hardware_validation: false,
      execution_timestamp: new Date().toISOString(),
      ...gitState(),
      software_versions: softwareVersions(),
      evidence: [],
      notes: [reason],
    },
    meta.test_id,
  );
}

/**
 * Wraps vitest `it`: each case's outcome and evidence are collected; `finish()` (call in afterAll)
 * writes the JSON report. PASS only if >=1 case ran and every case's assertions held.
 */
export class CusTest {
  private cases: CaseResult[] = [];
  /** Number of cases registered via it(); a run that executed fewer (e.g. vitest -t filter, skip) is incomplete. */
  private registered = 0;
  constructor(private meta: TestMeta) {}

  /** null when every registered case ran; otherwise why this run cannot be recorded as PASS/FAIL. */
  incompleteReason(): string | null {
    if (this.registered === 0) return "no cases registered";
    if (this.cases.length < this.registered) return `incomplete run: ${this.cases.length} of ${this.registered} registered case(s) executed`;
    return null;
  }

  it(name: string, fn: (ev: (label: string, value: unknown) => void) => Promise<void> | void) {
    this.registered++;
    vitestIt(`${this.meta.test_id} ${name}`, async () => {
      const evidence: Record<string, unknown> = {};
      try {
        await fn((l, v) => {
          evidence[l] = v;
        });
        this.cases.push({ name, status: "PASS", evidence });
      } catch (e) {
        this.cases.push({ name, status: "FAIL", error: redactUrls((e as Error).message.slice(0, 500)), evidence });
        throw e;
      }
    });
  }

  finish(extraNotes: string[] = []) {
    const incomplete = this.incompleteReason();
    const anyFail = this.cases.some((c) => c.status === "FAIL");
    // incomplete + no failure => NOT TESTED (never PASS, never a false FAIL); a failed case is always FAIL
    const status: Status = anyFail ? "FAIL" : incomplete ? "NOT TESTED" : "PASS";
    const allPass = status === "PASS";
    writeRecord(
      {
        project: "CryptLotto Custody Lab",
        ...this.meta,
        network: this.meta.network ?? "Local anvil (EVM, chain 31337)",
        chain_id: this.meta.chain_id ?? 31337,
        status,
        actual: allPass ? `${this.cases.length} case(s) passed` : anyFail ? `failed: ${this.cases.filter((c) => c.status === "FAIL").map((c) => c.name).join("; ")}` : `${incomplete}; not recorded as PASS`,
        registered_cases: this.registered,
        executed_cases: this.cases.length,
        hardware_device: null,
        hardware_validation: false,
        signer_type: "software lab wallets (ethers); NOT hardware",
        execution_timestamp: new Date().toISOString(),
        ...gitState(),
        software_versions: softwareVersions(),
        cases: this.cases,
        evidence: this.cases.map((c) => c.evidence),
        notes: [...(this.meta.limitations ?? []), ...extraNotes],
      },
      this.meta.test_id,
    );
  }
}
