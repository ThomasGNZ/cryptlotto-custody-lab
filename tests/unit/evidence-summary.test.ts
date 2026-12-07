import { describe, it, expect } from "vitest";
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Mnemonic } from "ethers";
import { buildMatrix, recordHardwareResult } from "../../src/hardware/matrix.js";
import { generateReports, scanForSensitive } from "../../src/evidence/summary.js";

const rec = (id: string, status: string, extra: object = {}) =>
  JSON.stringify({ test_id: id, status, hardware_validation: false, hardware_device: null, execution_timestamp: "2026-11-30T00:00:00Z", ...extra });

function setup(records: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), "lab-ev-"));
  const results = join(dir, "results"), reports = join(dir, "reports");
  require_mkdir(results);
  for (const [id, text] of Object.entries(records)) writeFileSync(join(results, `${id}.json`), text);
  return { results, reports };
}
import { mkdirSync } from "node:fs";
const require_mkdir = (p: string) => mkdirSync(p, { recursive: true });

describe("evidence summary", () => {
  it("missing records count as NOT TESTED, never silently PASS", () => {
    const { results, reports } = setup({ "TEST-003": rec("TEST-003", "PASS") });
    const { rows, summary } = generateReports({ resultsDir: results, reportsDir: reports, hw: buildMatrix(), versions: {} });
    expect(rows.find((r) => r.id === "TEST-003")!.automated_status).toBe("PASS");
    expect(rows.find((r) => r.id === "TEST-004")!.automated_status).toBe("NOT TESTED");
    expect(summary.automated_records.total).toBe(1);
  });

  it("a FAIL in any sub-record makes the test FAIL; automated PASS never makes it complete without hardware", () => {
    const all = Object.fromEntries(["003","004","005","006","007","008","009","010","011","012","013","014","015","017","018"].map((n) => [`TEST-${n}`, rec(`TEST-${n}`, "PASS")]));
    all["TEST-015a"] = rec("TEST-015a", "FAIL");
    all["TEST-018a"] = rec("TEST-018a", "PASS");
    const { results, reports } = setup(all);
    const { rows, summary } = generateReports({ resultsDir: results, reportsDir: reports, hw: buildMatrix(), versions: {} });
    expect(rows.find((r) => r.id === "TEST-015")!.automated_status).toBe("FAIL");
    expect(rows.every((r) => !r.complete)).toBe(true);
    expect(summary.cus002_matrix.fully_complete).toBe(0);
    expect(summary.hardware_matrix.hardware_validated).toBe(0);
    expect(summary.lab_ready).toBe(false);
    expect(existsSync(join(reports, "CUS-002-compliance-matrix.md"))).toBe(true);
  });

  it("hardware status comes only from the matrix (PARTIAL when some devices/checks pass)", () => {
    const { results, reports } = setup({ "TEST-004": rec("TEST-004", "PASS") });
    const hw = buildMatrix();
    const i = hw.findIndex((e) => e.cus002_test === "TEST-004");
    hw[i] = recordHardwareResult(hw[i], "PASS", { operator: "op", deviceModel: "Ledger Flex", firmware: "x", observedDisplay: "chainId and verifyingContract on screen", captureRef: "vault://c", timestamp: "2026-12-01T00:00:00Z" });
    const { rows, summary } = generateReports({ resultsDir: results, reportsDir: reports, hw, versions: {} });
    expect(rows.find((r) => r.id === "TEST-004")!.hardware_status).toBe("PARTIAL");
    expect(summary.hardware_matrix.PASS).toBe(1);
  });

  it("refuses to write reports when a record contains sensitive-looking data", () => {
    const { results, reports } = setup({ "TEST-003": rec("TEST-003", "PASS", { privateKey: "0x" + "ab".repeat(32) }) });
    expect(() => generateReports({ resultsDir: results, reportsDir: reports, hw: buildMatrix(), versions: {} })).toThrow(/sensitive/);
    expect(existsSync(join(reports, "summary.json"))).toBe(false);
  });

  it("scanner: flags keys/PEM/credentials, allows hashes and booleans", () => {
    expect(scanForSensitive(JSON.stringify({ tx_hash: "0x" + "ab".repeat(32), seed_used: false }))).toEqual([]);
    expect(scanForSensitive(JSON.stringify({
      totals_by_class: { HEX_PRIVATE_KEY_CANDIDATE: 135 },
      totals_by_detector: { "hex64-key-candidate": { HEX_PRIVATE_KEY_CANDIDATE: 135 } },
      confirmed_secret_finding_count: 0,
    }))).toEqual([]);
    expect(scanForSensitive(JSON.stringify({ mnemonic: "x" })).length).toBe(1);
    expect(scanForSensitive(JSON.stringify({ recovery_phrase: "x" })).length).toBe(1);
    const validFixture = Mnemonic.entropyToPhrase(`0x${"00".repeat(16)}`);
    expect(scanForSensitive(JSON.stringify({ note: `fixture: ${validFixture}` }))).toContain("possible recovery phrase");
    const punctuationSeparated = JSON.stringify({ note: `mnemonic words: ${validFixture.split(" ").join(", ")}` });
    expect(scanForSensitive(punctuationSeparated)).toEqual([]);
    expect(scanForSensitive(JSON.stringify({ executed_after_recovery: "0xabc" }))).toEqual([]); // false positive found in real run
    expect(scanForSensitive("-----BEGIN EC PRIVATE KEY-----").length).toBeGreaterThan(0);
    expect(scanForSensitive(JSON.stringify({ note: "Authorization: Bearer abcdefghijklmnopqrstuvwxyz123" })).length).toBeGreaterThan(0);
  });

  it("summary json is parseable and carries the scope statement", () => {
    const { results, reports } = setup({});
    generateReports({ resultsDir: results, reportsDir: reports, hw: buildMatrix(), versions: { node: "x" } });
    const s = JSON.parse(readFileSync(join(reports, "summary.json"), "utf8")).summary;
    expect(s.scope_statement).toMatch(/Not hardware validation/);
    expect(s.hardware_matrix.hardware_validated).toBe(0);
  });
});
