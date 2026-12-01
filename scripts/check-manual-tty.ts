/** Validates evidence/manual/windows-tty-manual-test.json. Exit 0 = PASS, 1 = FAIL or inconsistent record, 2 = NOT TESTED. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateManualRecord, type ManualRecord } from "../src/evidence/manualTest.js";

const file = process.argv[2] ?? resolve(fileURLToPath(new URL("../evidence/manual/", import.meta.url)), "windows-tty-manual-test.json");
const rec = JSON.parse(readFileSync(file, "utf8")) as ManualRecord;
const v = evaluateManualRecord(rec);
console.log(`MANUAL-TTY-001 recorded status: ${rec.status} | computed from observations: ${v.computed} | consistent: ${v.consistent}`);
for (const p of v.problems) console.log(` - ${p}`);
const answered = rec.steps.filter((s) => s.observed !== null).length;
console.log(`steps answered: ${answered}/${rec.steps.length}`);
process.exit(!v.consistent ? 1 : v.computed === "PASS" ? 0 : v.computed === "FAIL" ? 1 : 2);
