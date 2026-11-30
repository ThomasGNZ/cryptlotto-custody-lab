/**
 * CUS-002 section 11 tests known to this lab. Only the IDs given in the project brief are listed.
 * TEST-001, TEST-002, TEST-016 and anything after TEST-018 are NOT included because the text of
 * Document 11 was not provided; they must be added here, never guessed.
 */
export interface CatalogEntry {
  id: string;
  title: string;
  /** evidence/test-results record ids that provide the automated (software-only) result. */
  automatedRecords: string[];
  /** Needs the full-scope real service/process, beyond what the automated records cover. */
  notes?: string;
}

export const CUS002_CATALOG: CatalogEntry[] = [
  { id: "TEST-003", title: "Conexión con Safe", automatedRecords: ["TEST-003"] },
  { id: "TEST-004", title: "Firma SafeTx EIP-712", automatedRecords: ["TEST-004"] },
  { id: "TEST-005", title: "Verificación de dominio", automatedRecords: ["TEST-005"] },
  { id: "TEST-006", title: "Transferencia ERC-20", automatedRecords: ["TEST-006"] },
  { id: "TEST-007", title: "Alteración de destinatario y cantidad", automatedRecords: ["TEST-007"] },
  { id: "TEST-008", title: "Batch", automatedRecords: ["TEST-008"] },
  { id: "TEST-009", title: "Operaciones administrativas", automatedRecords: ["TEST-009"] },
  { id: "TEST-010", title: "CALL y DELEGATECALL", automatedRecords: ["TEST-010"] },
  { id: "TEST-011", title: "Allowances", automatedRecords: ["TEST-011"] },
  { id: "TEST-012", title: "Modules y Guards", automatedRecords: ["TEST-012"] },
  { id: "TEST-013", title: "Rechazo de transacciones manipuladas", automatedRecords: ["TEST-013"] },
  { id: "TEST-014", title: "Inconsistencia entre propuesta y datos de firma", automatedRecords: ["TEST-014"] },
  {
    id: "TEST-015", title: "Indisponibilidad de servicios", automatedRecords: ["TEST-015", "TEST-015a"],
    notes: "Only the RPC subset is automated (TEST-015a). Full test needs Safe{Wallet}/Transaction Service/signing apps.",
  },
  { id: "TEST-017", title: "Pérdida de un propietario y funcionamiento del quórum", automatedRecords: ["TEST-017"] },
  {
    id: "TEST-018", title: "Independencia de propietarios", automatedRecords: ["TEST-018", "TEST-018a"],
    notes: "Only address/key distinctness is automated (TEST-018a). Organisational independence needs Security/Custody.",
  },
];
