import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { evaluateManualRecord, type ManualRecord } from "../../src/evidence/manualTest.js";

const SENTENCE = "I performed every step myself on a real Windows terminal and recorded what I saw";
const load = (): ManualRecord => JSON.parse(readFileSync(fileURLToPath(new URL("../../evidence/manual/windows-tty-manual-test.json", import.meta.url)), "utf8"));
const filled = (r: ManualRecord): ManualRecord => ({
  ...r, operator: "Operator", executed_on: "2026-12-02T10:00:00Z", environment: { os: "Windows 11", terminal: "Windows Terminal", powershell: "7.4", node: "v24" },
  steps: r.steps.map((s) => ({ ...s, observed: "yes" })), attestation: SENTENCE,
});

describe("manual Windows TTY record", () => {
  it("as shipped it is NOT TESTED and consistent (no operator has run it)", () => {
    const r = load();
    expect(r.status).toBe("NOT TESTED");
    expect(r.steps.length).toBeGreaterThanOrEqual(10);
    expect(r.steps.every((s) => s.observed === null)).toBe(true);
    expect(evaluateManualRecord(r)).toMatchObject({ computed: "NOT TESTED", consistent: true });
  });
  it("writing PASS by hand without observations is rejected as inconsistent", () => {
    const v = evaluateManualRecord({ ...load(), status: "PASS" });
    expect(v.consistent).toBe(false);
    expect(v.computed).toBe("NOT TESTED");
  });
  it("all steps 'yes' but missing operator/date/environment/attestation is still not PASS", () => {
    const f = filled(load());
    expect(evaluateManualRecord({ ...f, operator: "" }).computed).toBe("NOT TESTED");
    expect(evaluateManualRecord({ ...f, executed_on: " " }).computed).toBe("NOT TESTED");
    expect(evaluateManualRecord({ ...f, environment: { ...f.environment, terminal: "" } }).computed).toBe("NOT TESTED");
    expect(evaluateManualRecord({ ...f, attestation: "ok" }).computed).toBe("NOT TESTED");
  });
  it("a single step observed as 'no' makes it FAIL; one unanswered step keeps it NOT TESTED", () => {
    const f = filled(load());
    expect(evaluateManualRecord({ ...f, steps: f.steps.map((s, i) => (i === 3 ? { ...s, observed: "no" as const } : s)), status: "FAIL" })).toMatchObject({ computed: "FAIL", consistent: true });
    expect(evaluateManualRecord({ ...f, steps: f.steps.map((s, i) => (i === 3 ? { ...s, observed: null } : s)) }).computed).toBe("NOT TESTED");
  });
  it("a completely filled record with the exact attestation computes PASS (shape check only; this test does not claim any operator ran it)", () => {
    const f = filled(load());
    expect(evaluateManualRecord({ ...f, status: "PASS" })).toMatchObject({ computed: "PASS", consistent: true });
  });
});
