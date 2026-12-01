/**
 * Generates docs/TEST_TRACEABILITY_MATRIX.md from (a) a hand-maintained mapping and (b) the REAL evidence records.
 * Status is read from evidence JSON only; the existence of a test file never yields PASS.
 */
import { existsSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DEFAULT_DIRS, buildMatrixRows, loadRecords } from "../src/evidence/summary.js";
import { buildMatrix, HW_CHECKS } from "../src/hardware/matrix.js";

interface Map { impl: string[]; tests: string[]; type: string }
const A = "tests/cus002/a-basic.test.ts", B = "tests/cus002/b-batch-admin.test.ts", C = "tests/cus002/c-modules-manipulation.test.ts", D = "tests/cus002/d-resilience.test.ts";
const MAP: Record<string, Map> = {
  "TEST-001": { impl: [], tests: [], type: "no definido (texto del Documento 11 no proporcionado)" },
  "TEST-002": { impl: [], tests: [], type: "no definido (texto del Documento 11 no proporcionado)" },
  "TEST-003": { impl: ["src/safe/labSafe.ts", "src/safe/localInfra.ts"], tests: [A, "tests/safe/safe-3of5.test.ts", "tests/audit/p4-safe-3of5-validation.test.ts"], type: "automatizada, anvil local, wallets de software" },
  "TEST-004": { impl: ["src/eip712/safeTx.ts", "src/safe/proposal.ts"], tests: [A, "tests/eip712/safeTx.test.ts"], type: "automatizada, anvil local, wallets de software" },
  "TEST-005": { impl: ["src/eip712/safeTx.ts"], tests: [A, "tests/eip712/safeTx.test.ts"], type: "automatizada, anvil local (casos negativos on-chain)" },
  "TEST-006": { impl: ["src/safe/proposal.ts", "src/decoder/decode.ts", "src/security/txPolicy.ts"], tests: [A, "tests/safe/safe-flow.test.ts"], type: "automatizada, anvil local" },
  "TEST-007": { impl: ["src/decoder/decode.ts", "src/security/txPolicy.ts"], tests: [A], type: "automatizada, anvil local (negativa)" },
  "TEST-008": { impl: ["contracts/TestBatch.sol", "src/decoder/decode.ts"], tests: [B, "test/TestBatch.t.sol"], type: "automatizada, anvil local + Foundry" },
  "TEST-009": { impl: ["src/decoder/decode.ts", "src/safe/labSafe.ts"], tests: [B], type: "automatizada, anvil local" },
  "TEST-010": { impl: ["contracts/mocks/DelegateWriter.sol", "src/decoder/decode.ts", "src/security/txPolicy.ts"], tests: [B, "tests/audit/p3-decoder-hardware-evidence.test.ts"], type: "automatizada, anvil local (demostración de riesgo)" },
  "TEST-011": { impl: ["src/decoder/decode.ts", "src/security/txPolicy.ts", "contracts/TestToken.sol"], tests: [B, "tests/audit/p3-decoder-hardware-evidence.test.ts"], type: "automatizada, anvil local" },
  "TEST-012": { impl: ["contracts/mocks/MockModule.sol", "contracts/mocks/MockGuard.sol", "src/decoder/decode.ts"], tests: [C], type: "automatizada, anvil local" },
  "TEST-013": { impl: ["src/security/txPolicy.ts", "src/decoder/decode.ts"], tests: [C, "tests/audit/p3-decoder-hardware-evidence.test.ts"], type: "automatizada, unitaria/política (prototipo de laboratorio)" },
  "TEST-014": { impl: ["src/security/consistency.ts", "src/eip712/safeTx.ts"], tests: [C], type: "automatizada, anvil local" },
  "TEST-015": { impl: ["src/security/networkGuard.ts"], tests: [D, "tests/security/rpc-swap.test.ts"], type: "parcial: solo subconjunto RPC (015a) automatizado" },
  "TEST-016": { impl: [], tests: [], type: "no definido (texto del Documento 11 no proporcionado)" },
  "TEST-017": { impl: ["src/safe/labSafe.ts"], tests: [D], type: "automatizada, anvil local" },
  "TEST-018": { impl: ["src/safe/labSafe.ts"], tests: [D], type: "parcial: solo distinción de direcciones/claves (018a); independencia organizativa requiere Seguridad/Custodia" },
};

const records = loadRecords(DEFAULT_DIRS.resultsDir);
const rows = buildMatrixRows(records, buildMatrix());
const rowById = new Map(rows.map((r) => [r.id, r]));
const fileOk = (f: string) => (existsSync(fileURLToPath(new URL(`../${f}`, import.meta.url))) ? f : `${f} (**FALTA**)`);

const out: string[] = [
  "# Matriz de trazabilidad: Documento 11 (TEST-001 a TEST-018)",
  "",
  `Generada automáticamente por \`scripts/generate-traceability.ts\` el ${new Date().toISOString()} a partir de los registros reales de \`evidence/test-results/\`.`,
  "",
  "> **Regla:** el estado sale solo del registro de evidencia. Que exista un archivo de prueba no implica PASS. Los IDs no se han renumerado. Los resultados son de laboratorio (anvil local, wallets de software); **no son validación de hardware**.",
  "",
  "| ID | Implementación | Test | Tipo | Estado real (automatizado) | Hardware | Dependencia de hardware | Evidencia |",
  "|---|---|---|---|---|---|---|---|",
];
for (let n = 1; n <= 18; n++) {
  const id = `TEST-${String(n).padStart(3, "0")}`;
  const m = MAP[id];
  const row = rowById.get(id);
  const hwChecks = HW_CHECKS.filter((h) => h.cus002_test === id).map((h) => h.id);
  const status = row ? row.automated_status : "NOT TESTED (sin implementación)";
  const hw = row ? row.hardware_status : "NOT TESTED";
  const dep = !m.impl.length ? "No determinable" : hwChecks.length ? `Sí (${hwChecks.join(", ")})` : "No determinado (sin comprobación HW asignada; confirmar con Documento 11)";
  const commitOf = (rid: string) => {
    const rec = records.find((x) => x.test_id === rid) as { git_commit?: string | null; git_dirty?: boolean | null } | undefined;
    return rec?.git_commit ? `, commit ${rec.git_commit.slice(0, 8)}${rec.git_dirty ? "+dirty" : ""}` : "";
  };
  const ev = row ? row.automated_records.map((r) => (r.sha256 ? `${r.id}.json (sha256 ${r.sha256.slice(0, 12)}…, ${r.status}${commitOf(r.id)})` : `${r.id}: sin registro`)).join("<br>") : "ninguna";
  out.push(`| ${id} | ${m.impl.map(fileOk).join("<br>") || "—"} | ${m.tests.map(fileOk).join("<br>") || "—"} | ${m.type} | ${status} | ${hw} | ${dep} | ${ev} |`);
}
out.push(
  "",
  "## Lectura",
  "- **PASS (automatizado)** = las aserciones se ejecutaron y se cumplieron en anvil local con wallets de software. No equivale a TEST completo del Documento 11.",
  "- **Hardware NOT TESTED** = ningún dispositivo físico conectado (Keystone 3 Pro, Ledger Flex, Trezor Safe 5/7).",
  "- **TEST-001, TEST-002 y TEST-016**: el texto del Documento 11 no se proporcionó; no hay implementación ni evidencia. No se inventan.",
  "- **TEST-015 y TEST-018** figuran NOT TESTED porque solo un subconjunto (015a RPC, 018a direcciones) está automatizado.",
  "",
);
// ---- Appendix: hardening tests (NOT Document 11 ids) with their REAL results from the last `npm run test:report` ----
const AREA: [RegExp, string][] = [
  [/^tests\/security\/(networkGuard|rpc-swap)/, "Network Guard"], [/^tests\/security\/keys|keygen-runtime/, "Gestión de claves / deployer / .env"],
  [/^tests\/preflight/, "Preflight Amoy"], [/^tests\/safe/, "Safe 3/5"], [/^tests\/eip712/, "EIP-712 / SafeTx"],
  [/^tests\/cus002/, "CUS-002 (Documento 11)"], [/^tests\/hardware/, "Adaptadores hardware (plomería, no hardware)"],
  [/^tests\/audit\/p1/, "Auditoría: Network Guard"], [/^tests\/audit\/p2/, "Auditoría: firmas / nonces / bytecode"],
  [/^tests\/audit\/p3/, "Auditoría: decoder / hardware / evidencias"], [/^tests\/audit\/p4/, "Auditoría: Safe 3/5 10 pasos"],
  [/^tests\/audit\/(p5|p6|p7)/, "Auditoría: gas / política / higiene"], [/^tests\/unit/, "Unitarias (evidencias)"], [/^tests\/(erc20|batch|governance)/, "Otras"],
];
const vitestFile = fileURLToPath(new URL("../evidence/reports/vitest-results.json", import.meta.url));
out.push("", "## Anexo: pruebas de endurecimiento y regresión (no son IDs del Documento 11)");
if (existsSync(vitestFile)) {
  const v = JSON.parse((await import("node:fs")).readFileSync(vitestFile, "utf8"));
  out.push("", `Fuente: \`evidence/reports/vitest-results.json\` (generado ${v.generated_at}, commit ${String(v.git_commit).slice(0, 8)}${v.git_dirty ? "+dirty" : ""}, Node ${v.node}). Reproducir: \`npm run test:report\`.`,
    "", `**Totales:** ${v.totals.tests} tests en ${v.totals.files} archivos: PASS ${v.totals.PASS}, FAIL ${v.totals.FAIL}, NOT TESTED ${v.totals["NOT TESTED"]}.`, "",
    "| Área | Archivo | Tests | PASS | FAIL |", "|---|---|---|---|---|");
  for (const f of v.per_file as { file: string; tests: number; PASS: number; FAIL: number }[]) {
    out.push(`| ${AREA.find(([re]) => re.test(f.file))?.[1] ?? "Otros"} | ${f.file} | ${f.tests} | ${f.PASS} | ${f.FAIL} |`);
  }
  out.push("", "<details><summary>Detalle por test</summary>", "", "| Archivo | Test | Resultado |", "|---|---|---|");
  for (const t of v.tests as { file: string; name: string; status: string }[]) out.push(`| ${t.file} | ${t.name.replace(/\|/g, "\\|")} | ${t.status} |`);
  out.push("", "</details>");
} else {
  out.push("", "NOT TESTED: no `evidence/reports/vitest-results.json` found; run `npm run test:report`.");
}
// ---- Requisitos de la Fase 3 (segunda pasada) -> pruebas que los cubren, con estado calculado de los resultados reales ----
{
  const fs = await import("node:fs");
  const REQS: { id: string; req: string; files: string[]; manual?: string }[] = [
    { id: "F3-1a", req: "Sin LAB_FUNDER_PRIVATE_KEY en claro; keystores JSON v3 cifrados", files: ["tests/security/keys.test.ts", "tests/security/keygen-runtime.test.ts"] },
    { id: "F3-1b", req: "Passphrase solicitada en tiempo de ejecución, sin guardarla (archivos, entorno, evidencias)", files: ["tests/security/passphrase-corruption.test.ts"], manual: "El prompt oculto en una terminal real (TTY de Windows) NO se ha probado: solo con flujos simulados." },
    { id: "F3-1c", req: "Cifrado, descifrado, contraseña incorrecta, corrupción y recuperación entre procesos", files: ["tests/security/keys.test.ts", "tests/security/passphrase-corruption.test.ts", "tests/security/owners-recovery.test.ts"] },
    { id: "F3-2", req: "Owners: persistencia cifrada, solo direcciones en evidencias, recuperación entre ejecuciones, 3 de 5 tras reiniciar, recuperación incompleta nunca PASS", files: ["tests/security/owners-recovery.test.ts"] },
    { id: "F3-3", req: "Preflight Amoy: 2 proveedores, chain id, bloque, bytecode, hashes Safe, MCOPY, gas y fee history, abortar ante inconsistencias, sin transacciones", files: ["tests/preflight/amoy-preflight.test.ts"], manual: "Ejecución real contra Amoy: ver sección de preflight real (solo lectura)." },
    { id: "F3-4", req: "Hardware: expectedAddress obligatorio, dispositivo = propietario esperado, firma no válida solo por coincidir con la dirección del dispositivo", files: ["tests/hardware/adapters.test.ts", "tests/hardware/ownership.test.ts"], manual: "Dispositivos físicos: NOT TESTED (56/56)." },
    { id: "F3-5", req: "Motor de políticas: allowances, importe cero, batches, CALL/DELEGATECALL, modules y guards", files: ["tests/audit/p3-decoder-hardware-evidence.test.ts", "tests/audit/p6-phase3-regression.test.ts", "tests/audit/p8-policy-completeness.test.ts", "tests/cus002/b-batch-admin.test.ts", "tests/cus002/c-modules-manipulation.test.ts"] },
    { id: "F35-4", req: "Fase 3.5: recuperación del Safe (10 combinaciones 3-de-5, threshold exacto 3, nonce, sin fugas)", files: ["tests/audit/p9-recovery-independent.test.ts", "tests/security/owners-recovery.test.ts"] },
    { id: "F35-3", req: "Fase 3.5: registro manual Windows TTY (no puede ser PASS sin operador)", files: ["tests/audit/p10-manual-record.test.ts"], manual: "El test manual en una terminal real de Windows: NOT TESTED hasta que el operador lo ejecute (docs/WINDOWS_TTY_MANUAL_TEST.md)." },
    { id: "F3-7", req: "Regresión de red y evidencias", files: ["tests/security/networkGuard.test.ts", "tests/security/rpc-swap.test.ts", "tests/audit/p1-guard.test.ts", "tests/unit/evidence-summary.test.ts", "tests/audit/p7-source-hygiene.test.ts"] },
  ];
  out.push("", "## Requisitos de la Fase 3 (segunda pasada) y su estado real", "");
  if (!existsSync(vitestFile)) out.push("NOT TESTED: falta `evidence/reports/vitest-results.json` (ejecuta `npm run test:report`).");
  else {
    const v = JSON.parse(fs.readFileSync(vitestFile, "utf8")) as { tests: { file: string; status: string }[] };
    out.push("| Req | Requisito | Archivos de prueba | Tests | PASS | FAIL | Estado | Pendiente / manual |", "|---|---|---|---|---|---|---|---|");
    for (const r of REQS) {
      const t = v.tests.filter((x) => r.files.includes(x.file));
      const pass = t.filter((x) => x.status === "PASS").length, fail = t.filter((x) => x.status === "FAIL").length;
      const missing = r.files.filter((f) => !t.some((x) => x.file === f));
      const status = missing.length || !t.length ? "NOT TESTED (faltan resultados de " + (missing.join(", ") || "ninguno") + ")" : fail ? "FAIL" : "PASS (automatizado)";
      out.push(`| ${r.id} | ${r.req} | ${r.files.join("<br>")} | ${t.length} | ${pass} | ${fail} | ${status} | ${r.manual ?? "—"} |`);
    }
  }
}
// ---- Preflight de Amoy (lectura): resultado real más reciente ----
{
  const fs = await import("node:fs");
  const dir = fileURLToPath(new URL("../evidence/reports/", import.meta.url));
  const files = fs.readdirSync(dir).filter((n) => /^amoy-preflight-.*\.json$/.test(n)).sort();
  out.push("", "## Preflight real de Polygon Amoy (solo lectura, sin transacciones)", "");
  if (!files.length) out.push("NOT TESTED: no se ha ejecutado `npm run preflight:amoy` contra Amoy.");
  for (const n of files) {
    const r = JSON.parse(fs.readFileSync(dir + n, "utf8"));
    out.push(`- \`${n}\`: **${r.verdict}** (${r.checks.filter((c: any) => c.status === "PASS").length}/${r.checks.length} checks PASS; fallidos: ${r.checks.filter((c: any) => c.status === "FAIL").map((c: any) => c.id).join(", ") || "ninguno"}; transacciones enviadas: ${r.transactions_sent}; proveedores: ${r.providers.primary} + ${r.providers.secondary}).`);
  }
}
writeFileSync(fileURLToPath(new URL("../docs/TEST_TRACEABILITY_MATRIX.md", import.meta.url)), out.join("\n"));
console.log(`wrote docs/TEST_TRACEABILITY_MATRIX.md (${records.length} evidence records read)`);
