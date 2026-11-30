export type HwDevice = "keystone-3-pro" | "ledger-flex" | "trezor-safe-5" | "trezor-safe-7";
export const HW_DEVICES: HwDevice[] = ["keystone-3-pro", "ledger-flex", "trezor-safe-5", "trezor-safe-7"];

export type HwCategory = "needs-hardware" | "needs-manual-validation" | "needs-security-approval";
export type HwStatus = "PASS" | "FAIL" | "BLOCKED" | "NOT TESTED";

export interface HwCheck {
  id: string;
  cus002_test: string;
  title: string;
  /** What a human must observe on the device screen / in the flow. */
  observe: string;
  categories: HwCategory[];
}

/** Checklist that CANNOT be satisfied by software signers. IDs are this lab's own (HW-xx), mapped to CUS-002 tests. */
export const HW_CHECKS: HwCheck[] = [
  { id: "HW-01", cus002_test: "TEST-003", title: "Pairing and address derivation", observe: "Device address equals the Safe owner address; derivation path recorded", categories: ["needs-hardware"] },
  { id: "HW-02", cus002_test: "TEST-004", title: "SafeTx EIP-712 signature on device", observe: "Device signs SafeTx typed data; ethers recovers the owner; Safe accepts it", categories: ["needs-hardware"] },
  { id: "HW-03", cus002_test: "TEST-005", title: "Domain shown on device", observe: "chainId and verifyingContract (Safe) readable on screen, or explicitly only a hash", categories: ["needs-hardware", "needs-manual-validation"] },
  { id: "HW-04", cus002_test: "TEST-006", title: "ERC-20 transfer fields on device", observe: "Recipient, token contract and amount readable on screen (or only hashes)", categories: ["needs-hardware", "needs-manual-validation"] },
  { id: "HW-05", cus002_test: "TEST-007", title: "Altered recipient/amount visible on device", observe: "A tampered recipient/amount shows different on-screen values or a different hash than the reviewed proposal", categories: ["needs-hardware", "needs-manual-validation"] },
  { id: "HW-06", cus002_test: "TEST-008", title: "Batch (MultiSend) display", observe: "Whether each inner transfer is visible; QR/frame limits for Keystone", categories: ["needs-hardware", "needs-manual-validation"] },
  { id: "HW-07", cus002_test: "TEST-009", title: "Administrative operation display", observe: "addOwner/removeOwner/swapOwner/changeThreshold identifiable on device", categories: ["needs-hardware", "needs-manual-validation"] },
  { id: "HW-08", cus002_test: "TEST-010", title: "CALL vs DELEGATECALL visible", observe: "operation field (0/1) visible on device for SafeTx", categories: ["needs-hardware", "needs-manual-validation"] },
  { id: "HW-09", cus002_test: "TEST-011", title: "Approve/allowance display", observe: "spender and amount (incl. unlimited) visible", categories: ["needs-hardware", "needs-manual-validation"] },
  { id: "HW-10", cus002_test: "TEST-012", title: "Module/guard operations display", observe: "enableModule/setGuard identifiable on device", categories: ["needs-hardware", "needs-manual-validation"] },
  { id: "HW-11", cus002_test: "TEST-014", title: "Proposal vs device-displayed data", observe: "Operator compares on-device fields/hash to the reviewed proposal digest", categories: ["needs-hardware", "needs-manual-validation"] },
  { id: "HW-12", cus002_test: "TEST-015", title: "Companion app / signing flow outage", observe: "Fallback signing path when vendor app/bridge/QR scanner is unavailable", categories: ["needs-hardware", "needs-manual-validation"] },
  { id: "HW-13", cus002_test: "TEST-017", title: "Device owner loss and replacement", observe: "Replace a lost device owner with a new device via swapOwner; quorum maintained", categories: ["needs-hardware", "needs-manual-validation"] },
  { id: "HW-14", cus002_test: "TEST-018", title: "Independent device/seed/custodian per owner", observe: "Distinct devices, seeds, custodians and locations; no shared dependency", categories: ["needs-hardware", "needs-manual-validation", "needs-security-approval"] },
];

export interface HwDeviceEvidence {
  operator: string;
  deviceModel: string;
  firmware: string;
  /** What was actually read from the screen. */
  observedDisplay: string;
  /** Path/ID of a photo or screen capture stored outside git. */
  captureRef: string;
  timestamp: string;
}

export interface HwEntry {
  device: HwDevice;
  check: string;
  cus002_test: string;
  status: HwStatus;
  hardware_validation: boolean;
  hardware_device: HwDevice | null;
  categories: HwCategory[];
  evidence: HwDeviceEvidence | null;
  notes: string[];
}

export function buildMatrix(): HwEntry[] {
  return HW_DEVICES.flatMap((device) =>
    HW_CHECKS.map<HwEntry>((c) => ({
      device, check: c.id, cus002_test: c.cus002_test, status: "NOT TESTED", hardware_validation: false, hardware_device: null,
      categories: c.categories, evidence: null, notes: [`Awaiting physical ${device}. ${c.observe}`],
    })),
  );
}

/** The ONLY way to set PASS/FAIL on a hardware check: requires complete human-supplied device evidence. */
export function recordHardwareResult(entry: HwEntry, status: "PASS" | "FAIL", evidence: HwDeviceEvidence): HwEntry {
  const missing = (Object.entries(evidence) as [string, string][]).filter(([, v]) => !v || !String(v).trim()).map(([k]) => k);
  if (missing.length) throw new Error(`[HW MATRIX] refusing ${status} for ${entry.device}/${entry.check}: missing evidence fields ${missing.join(", ")}`);
  if (/software|ethers|lab wallet|mock|fake/i.test(`${evidence.deviceModel} ${evidence.observedDisplay}`)) {
    throw new Error("[HW MATRIX] evidence describes a software/mock signer; cannot be recorded as hardware validation");
  }
  return { ...entry, status, hardware_validation: true, hardware_device: entry.device, evidence, notes: [...entry.notes, "Result entered by operator with device evidence"] };
}

export function summarizeMatrix(m: HwEntry[]) {
  const count = (s: HwStatus) => m.filter((e) => e.status === s).length;
  return { total: m.length, PASS: count("PASS"), FAIL: count("FAIL"), BLOCKED: count("BLOCKED"), "NOT TESTED": count("NOT TESTED"), hardware_validated: m.filter((e) => e.hardware_validation).length };
}
