import { DEFAULT_DIRS, generateReports } from "../src/evidence/summary.js";
import { softwareVersions } from "../src/evidence/recorder.js";
import { buildMatrix } from "../src/hardware/matrix.js";

const { summary, rows } = generateReports({ ...DEFAULT_DIRS, hw: buildMatrix(), versions: softwareVersions() });
console.log(JSON.stringify({ automated_records: summary.automated_records, cus002_matrix: summary.cus002_matrix, hardware_matrix: summary.hardware_matrix }, null, 2));
for (const r of rows) console.log(`${r.id}  auto=${r.automated_status.padEnd(10)} hw=${r.hardware_status.padEnd(10)} complete=${r.complete}`);
