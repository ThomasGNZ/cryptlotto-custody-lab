/**
 * Manual (operator-run) test records. A manual test can only be PASS if a human filled in EVERY observation and
 * attested to it; the file as shipped is NOT TESTED. The verdict is COMPUTED from the observations: writing
 * "PASS" into the status field by hand is rejected as inconsistent.
 */
export type Observed = "yes" | "no" | null;
export type ManualStatus = "PASS" | "FAIL" | "NOT TESTED";

export interface ManualStep { id: string; instruction: string; expected: string; observed: Observed; notes: string }
export interface ManualRecord {
  test_id: string;
  title: string;
  status: ManualStatus;
  operator: string;
  executed_on: string;
  environment: { os: string; terminal: string; powershell: string; node: string };
  steps: ManualStep[];
  attestation: string;
  [k: string]: unknown;
}

export interface ManualVerdict { computed: ManualStatus; consistent: boolean; problems: string[] }

export function evaluateManualRecord(r: ManualRecord): ManualVerdict {
  const problems: string[] = [];
  const filled = (s: string) => typeof s === "string" && s.trim().length > 0;
  const noRealMeta = !filled(r.operator) || !filled(r.executed_on) || !Object.values(r.environment ?? {}).every(filled);
  const anyNo = r.steps.some((s) => s.observed === "no");
  const allYes = r.steps.length > 0 && r.steps.every((s) => s.observed === "yes");
  const unanswered = r.steps.filter((s) => s.observed === null).map((s) => s.id);
  let computed: ManualStatus;
  if (anyNo) computed = "FAIL";
  else if (allYes && !noRealMeta && r.attestation === "I performed every step myself on a real Windows terminal and recorded what I saw") computed = "PASS";
  else computed = "NOT TESTED";
  if (allYes && noRealMeta) problems.push("all steps answered but operator, date or environment is missing: not accepted as PASS");
  if (allYes && !noRealMeta && computed !== "PASS") problems.push("attestation sentence missing or altered");
  if (unanswered.length && r.status !== "NOT TESTED") problems.push(`status ${r.status} but unanswered steps: ${unanswered.join(", ")}`);
  if (r.status === "PASS" && computed !== "PASS") problems.push("status says PASS but the observations do not support it");
  if (r.status === "FAIL" && computed !== "FAIL") problems.push("status says FAIL but no step was observed as failing");
  return { computed, consistent: problems.length === 0 && r.status === computed, problems };
}
