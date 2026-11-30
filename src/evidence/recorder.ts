import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { it as vitestIt } from "vitest";
import { assertNoSecrets } from "../security/secrets.js";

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
  const text = json(rec);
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
  constructor(private meta: TestMeta) {}

  it(name: string, fn: (ev: (label: string, value: unknown) => void) => Promise<void> | void) {
    vitestIt(`${this.meta.test_id} ${name}`, async () => {
      const evidence: Record<string, unknown> = {};
      try {
        await fn((l, v) => {
          evidence[l] = v;
        });
        this.cases.push({ name, status: "PASS", evidence });
      } catch (e) {
        this.cases.push({ name, status: "FAIL", error: (e as Error).message.slice(0, 500), evidence });
        throw e;
      }
    });
  }

  finish(extraNotes: string[] = []) {
    const allPass = this.cases.length > 0 && this.cases.every((c) => c.status === "PASS");
    writeRecord(
      {
        project: "CryptLotto Custody Lab",
        ...this.meta,
        network: this.meta.network ?? "Local anvil (EVM, chain 31337)",
        chain_id: this.meta.chain_id ?? 31337,
        status: allPass ? "PASS" : "FAIL",
        actual: allPass
          ? `${this.cases.length} case(s) passed`
          : `failed: ${this.cases.filter((c) => c.status === "FAIL").map((c) => c.name).join("; ") || "no cases executed"}`,
        hardware_device: null,
        hardware_validation: false,
        signer_type: "software lab wallets (ethers); NOT hardware",
        execution_timestamp: new Date().toISOString(),
        software_versions: softwareVersions(),
        cases: this.cases,
        evidence: this.cases.map((c) => c.evidence),
        notes: [...(this.meta.limitations ?? []), ...extraNotes],
      },
      this.meta.test_id,
    );
  }
}
