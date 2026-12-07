export type ToolHashClassification = { classification: "PUBLIC_TOOL_IMAGE_ID" | "ANALYZER_FINDING_ID"; justification: string };

/** Classify only explicit structured analyzer identifiers; ordinary 32-byte values remain review candidates. */
export function classifyToolHashEvidence(path: string, line: string, value: string, source: string): ToolHashClassification | null {
  const normalized = value.replace(/^0x/i, "").toLowerCase();
  if (path === "scripts/run-mythril-audit.ts" && /\bEXPECTED_IMAGE_ID\s*=/.test(line) && /sha256:/i.test(line) && line.toLowerCase().includes(normalized)) {
    return { classification: "PUBLIC_TOOL_IMAGE_ID", justification: "This is the pinned Docker image digest constant for the local Mythril analyzer, not a signing key." };
  }
  let root: unknown;
  try { root = JSON.parse(source); } catch { return null; }
  const matchingRecords = (value: unknown): Record<string, unknown>[] => {
    if (Array.isArray(value)) return value.flatMap(matchingRecords);
    if (!value || typeof value !== "object") return [];
    const record = value as Record<string, unknown>;
    return [record, ...Object.values(record).flatMap(matchingRecords)];
  };
  if (path === "evidence/reports/slither-raw.json" && /"id"\s*:/.test(line) && root && typeof root === "object" && (root as Record<string, unknown>).success === true) {
    const record = matchingRecords(root).find((r) => typeof r.id === "string" && r.id.toLowerCase() === normalized);
    if (record && typeof record.check === "string" && typeof record.first_markdown_element === "string") {
      return { classification: "ANALYZER_FINDING_ID", justification: "This is Slither's structured detector finding ID, paired with a detector name and source-location field, not a signing key." };
    }
  }
  if (path === "evidence/reports/mythril-findings.json" && /"image_id"\s*:/.test(line) && root && typeof root === "object") {
    const record = root as Record<string, unknown>;
    if (typeof record.image === "string" && record.image.startsWith("mythril/") && typeof record.image_id === "string" && record.image_id.toLowerCase().endsWith(normalized)) {
      return { classification: "PUBLIC_TOOL_IMAGE_ID", justification: "This is the recorded container image digest for the local Mythril analyzer, not a signing key." };
    }
  }
  return null;
}
