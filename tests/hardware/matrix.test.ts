import { describe, it, expect } from "vitest";
import { HW_CHECKS, HW_DEVICES, buildMatrix, recordHardwareResult, summarizeMatrix, type HwDeviceEvidence } from "../../src/hardware/matrix.js";

describe("hardware matrix", () => {
  it("covers 4 devices x all checks and every entry is NOT TESTED with no hardware validation", () => {
    const m = buildMatrix();
    expect(m).toHaveLength(HW_DEVICES.length * HW_CHECKS.length);
    expect(m.every((e) => e.status === "NOT TESTED" && !e.hardware_validation && e.hardware_device === null && e.evidence === null)).toBe(true);
    expect(summarizeMatrix(m)).toMatchObject({ PASS: 0, FAIL: 0, BLOCKED: 0, hardware_validated: 0, "NOT TESTED": m.length });
  });

  const good: HwDeviceEvidence = {
    operator: "Operator A", deviceModel: "Ledger Flex", firmware: "1.2.3", observedDisplay: "Screen showed chainId 80002 and verifyingContract 0xAAAA...",
    captureRef: "vault://captures/ledger-flex-hw02.jpg", timestamp: "2026-12-01T10:00:00Z",
  };

  it("refuses PASS/FAIL without complete device evidence", () => {
    const e = buildMatrix()[0];
    expect(() => recordHardwareResult(e, "PASS", { ...good, captureRef: "" })).toThrow(/missing evidence/);
    expect(() => recordHardwareResult(e, "PASS", { ...good, operator: "  " })).toThrow(/missing evidence/);
  });

  it("refuses evidence that describes a software/mock signer", () => {
    const e = buildMatrix()[0];
    expect(() => recordHardwareResult(e, "PASS", { ...good, deviceModel: "ethers lab wallet" })).toThrow(/software\/mock/);
  });

  it("accepts operator-supplied evidence (shape check only; no device is claimed by this test)", () => {
    const r = recordHardwareResult(buildMatrix()[0], "PASS", good);
    expect(r.status).toBe("PASS");
    expect(r.hardware_validation).toBe(true);
  });
});
