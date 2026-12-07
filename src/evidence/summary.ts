import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { Mnemonic } from "ethers";
import { CUS002_CATALOG, type CatalogEntry } from "./catalog.js";
import { HW_CHECKS, type HwEntry } from "../hardware/matrix.js";
import { type Status } from "./recorder.js";

export interface RecordFile {
  test_id: string;
  status: Status;
  description?: string;
  hardware_validation?: boolean;
  hardware_device?: string | null;
  execution_timestamp?: string;
  network?: string;
  chain_id?: number;
  notes?: string[];
  software_versions?: Record<string, string>;
  actual?: string;
  sha256: string;
}

const SENSITIVE_KEY = /private|secret|mnemonic|seed|passphrase|recovery[_\s-]?phrase/i;

/** Returns findings; a report is only written if there are none. */
export function scanForSensitive(text: string): string[] {
  const findings: string[] = [];
  const walk = (v: unknown, path: string) => {
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
    else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        // Numeric aggregate counters are metadata, not secret material. Keep the
        // exception narrow so a privateKey field with a numeric value stays suspicious.
        const aggregateCounter = typeof x === "number" && (
          /_(?:count|total)$/i.test(k) ||
          (k === "HEX_PRIVATE_KEY_CANDIDATE" && /\.totals_by_(?:class|detector)(?:\.|$)/.test(path))
        );
        if (SENSITIVE_KEY.test(k) && x != null && typeof x !== "boolean" && !aggregateCounter) findings.push(`sensitive-looking key "${path}.${k}"`);
        walk(x, `${path}.${k}`);
      }
    }
  };
  try {
    walk(JSON.parse(text), "$");
  } catch {
    findings.push("not valid JSON");
  }
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text)) findings.push("PEM private key block");
  const phraseCandidates = text.match(/\b(?:[a-z]{3,8}\s+){11,23}[a-z]{3,8}\b/gi) ?? [];
  if (phraseCandidates.some((phrase) => Mnemonic.isValidMnemonic(phrase.toLowerCase()))) findings.push("possible recovery phrase");
  if (/(?:api[_-]?key|authorization|bearer)\s*["':= ]+\s*[A-Za-z0-9_\-]{20,}/i.test(text)) findings.push("possible API credential");
  return findings;
}

export function loadRecords(dir: string): RecordFile[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const text = readFileSync(join(dir, f), "utf8");
      const j = JSON.parse(text);
      return { ...j, sha256: createHash("sha256").update(text).digest("hex") } as RecordFile;
    });
}

export type AutomatedStatus = Status;
export interface MatrixRow {
  id: string;
  title: string;
  automated_status: AutomatedStatus;
  automated_records: { id: string; status: Status; sha256: string | null; timestamp: string | null }[];
  hardware_status: "NOT TESTED" | "PASS" | "FAIL" | "PARTIAL" | "BLOCKED" | "N/A";
  hardware_checks: string[];
  requires_hardware: boolean;
  requires_manual: boolean;
  requires_security_approval: boolean;
  /** true only when automated PASS AND hardware PASS (never for unmapped tests) and no Security approval outstanding */
  complete: boolean;
  notes: string[];
}

function worst(statuses: Status[]): Status {
  if (statuses.includes("FAIL")) return "FAIL";
  if (statuses.includes("BLOCKED")) return "BLOCKED";
  if (statuses.includes("NOT TESTED")) return "NOT TESTED";
  return statuses.length ? "PASS" : "NOT TESTED";
}

export function buildMatrixRows(records: RecordFile[], hw: HwEntry[], catalog: CatalogEntry[] = CUS002_CATALOG): MatrixRow[] {
  const byId = new Map(records.map((r) => [r.test_id, r]));
  return catalog.map((c) => {
    const recs = c.automatedRecords.map((id) => ({ id, r: byId.get(id) }));
    const automated = worst(recs.map(({ r }) => (r ? r.status : "NOT TESTED")));
    const checks = HW_CHECKS.filter((h) => h.cus002_test === c.id);
    const hwEntries = hw.filter((e) => e.cus002_test === c.id);
    const hwStatuses = hwEntries.map((e) => e.status);
    let hardware_status: MatrixRow["hardware_status"] = "N/A";
    if (checks.length) {
      if (hwStatuses.includes("FAIL")) hardware_status = "FAIL";
      else if (hwStatuses.includes("BLOCKED")) hardware_status = "BLOCKED";
      else if (hwStatuses.every((s) => s === "PASS")) hardware_status = "PASS";
      else if (hwStatuses.some((s) => s === "PASS")) hardware_status = "PARTIAL";
      else hardware_status = "NOT TESTED";
    }
    const cats = new Set(checks.flatMap((h) => h.categories));
    const notes = [...(c.notes ? [c.notes] : [])];
    for (const { id, r } of recs) if (!r) notes.push(`No evidence record ${id}: treated as NOT TESTED`);
    // "N/A" means NO hardware check is mapped in this lab (unknown whether Document 11 needs a device): never auto-complete.
    if (hardware_status === "N/A") notes.push("No hardware check mapped for this test; confirm against Document 11 whether a device observation is required.");
    const complete = automated === "PASS" && hardware_status === "PASS" && !cats.has("needs-security-approval");
    return {
      id: c.id, title: c.title, automated_status: automated,
      automated_records: recs.map(({ id, r }) => ({ id, status: r ? r.status : "NOT TESTED", sha256: r?.sha256 ?? null, timestamp: r?.execution_timestamp ?? null })),
      hardware_status, hardware_checks: checks.map((h) => h.id),
      requires_hardware: cats.has("needs-hardware"), requires_manual: cats.has("needs-manual-validation"), requires_security_approval: cats.has("needs-security-approval"),
      complete, notes,
    };
  });
}

export function buildSummary(records: RecordFile[], rows: MatrixRow[], hw: HwEntry[], versions: Record<string, string>) {
  const cnt = (s: Status) => records.filter((r) => r.status === s).length;
  const hwCnt = (s: string) => hw.filter((e) => e.status === s).length;
  const ts = records.map((r) => r.execution_timestamp).filter(Boolean).sort() as string[];
  return {
    project: "CryptLotto Custody Lab",
    scope_statement:
      "Laboratory results on local anvil / software lab wallets. Not hardware validation, not production, not an approval of hardware, custody, governance, financing or legal authorisation.",
    generated_at: new Date().toISOString(),
    software_versions: versions,
    automated_records: {
      total: records.length, PASS: cnt("PASS"), FAIL: cnt("FAIL"), BLOCKED: cnt("BLOCKED"), "NOT TESTED": cnt("NOT TESTED"),
      records_claiming_hardware_validation: records.filter((r) => r.hardware_validation).length,
      oldest_record: ts[0] ?? null, newest_record: ts[ts.length - 1] ?? null,
    },
    cus002_matrix: {
      tests_in_catalog: rows.length,
      automated_PASS: rows.filter((r) => r.automated_status === "PASS").length,
      automated_FAIL: rows.filter((r) => r.automated_status === "FAIL").length,
      automated_BLOCKED: rows.filter((r) => r.automated_status === "BLOCKED").length,
      automated_NOT_TESTED: rows.filter((r) => r.automated_status === "NOT TESTED").length,
      requiring_hardware: rows.filter((r) => r.requires_hardware).length,
      requiring_manual_validation: rows.filter((r) => r.requires_manual).length,
      requiring_security_approval: rows.filter((r) => r.requires_security_approval).length,
      fully_complete: rows.filter((r) => r.complete).length,
      not_in_catalog: ["TEST-001", "TEST-002", "TEST-016", "TEST-019+ (Document 11 text not provided)"],
    },
    hardware_matrix: { total: hw.length, PASS: hwCnt("PASS"), FAIL: hwCnt("FAIL"), BLOCKED: hwCnt("BLOCKED"), "NOT TESTED": hwCnt("NOT TESTED"), hardware_validated: hw.filter((e) => e.hardware_validation).length },
    lab_ready: false,
    lab_ready_reason: "Set by the Phase 8 audit; this generator never declares readiness.",
  };
}

export function renderMatrixMarkdown(rows: MatrixRow[], summary: ReturnType<typeof buildSummary>): string {
  const lines = [
    "# CUS-002 Compliance Matrix (Document 11) — CryptLotto Custody Lab",
    "",
    `Generated: ${summary.generated_at}`,
    "",
    `> ${summary.scope_statement}`,
    "",
    "| Test | Title | Automated (software) | Hardware | Needs HW | Needs manual | Needs Security | Complete |",
    "|---|---|---|---|---|---|---|---|",
    ...rows.map((r) => `| ${r.id} | ${r.title} | ${r.automated_status} | ${r.hardware_status} | ${r.requires_hardware ? "yes" : "no"} | ${r.requires_manual ? "yes" : "no"} | ${r.requires_security_approval ? "yes" : "no"} | ${r.complete ? "yes" : "NO"} |`),
    "",
    "## Notes",
    ...rows.filter((r) => r.notes.length).map((r) => `- **${r.id}**: ${r.notes.join(" ")}`),
    "",
    "## Not in this matrix",
    `Document 11 text was not provided, so ${summary.cus002_matrix.not_in_catalog.join(", ")} are not tracked here.`,
    "",
  ];
  return lines.join("\n");
}

export interface GenerateOptions {
  resultsDir: string;
  reportsDir: string;
  hw: HwEntry[];
  versions: Record<string, string>;
}

/** Reads records, builds summary + matrix, scans for sensitive data, then writes. Throws on any finding. */
export function generateReports(o: GenerateOptions) {
  const records = loadRecords(o.resultsDir);
  const rows = buildMatrixRows(records, o.hw);
  const summary = buildSummary(records, rows, o.hw, o.versions);
  const json = JSON.stringify({ summary, matrix: rows }, null, 2);
  const md = renderMatrixMarkdown(rows, summary);
  const findings = [...scanForSensitive(json), ...records.flatMap((r) => scanForSensitive(readFileSync(join(o.resultsDir, `${r.test_id}.json`), "utf8")).map((f) => `${r.test_id}: ${f}`))];
  if (findings.length) throw new Error(`[EVIDENCE] sensitive data findings, report not written:\n${findings.join("\n")}`);
  mkdirSync(o.reportsDir, { recursive: true });
  writeFileSync(join(o.reportsDir, "summary.json"), json);
  writeFileSync(join(o.reportsDir, "CUS-002-compliance-matrix.md"), md);
  return { summary, rows };
}

export const DEFAULT_DIRS = {
  resultsDir: fileURLToPath(new URL("../../evidence/test-results/", import.meta.url)),
  reportsDir: fileURLToPath(new URL("../../evidence/reports/", import.meta.url)),
};
