import { mkdirSync, writeFileSync } from "node:fs";
import { buildMatrix, summarizeMatrix } from "../src/hardware/matrix.js";

const matrix = buildMatrix();
const report = {
  project: "CryptLotto Custody Lab",
  kind: "hardware-compatibility-matrix",
  generated_at: new Date().toISOString(),
  statement: "No physical device has been connected or tested. Every entry is NOT TESTED. Software-wallet results are NOT hardware validation.",
  summary: summarizeMatrix(matrix),
  entries: matrix,
};
mkdirSync(new URL("../evidence/reports/", import.meta.url), { recursive: true });
writeFileSync(new URL("../evidence/reports/hardware-matrix.json", import.meta.url), JSON.stringify(report, null, 2));
console.log(report.summary);
