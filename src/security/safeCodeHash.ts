export interface SafeCodeHashRecord {
  chainId: number;
  version: string;
  contract: string;
  address: string;
  codeHash: string;
}

export interface SafeCodeHashOccurrence {
  format: "json" | "markdown";
  contract: string;
  address: string;
  codeHash: string;
  field: string;
}

const norm = (s: string) => s.trim().replaceAll("`", "").toLowerCase();
const normHash = (s: string) => norm(s).replace(/^0x/, "");
const normContract = (s: string) => {
  const v = norm(s).replace(/[^a-z0-9]/g, "");
  const aliases: Record<string, string> = {
    "safel2singleton": "safel2singleton", "safel2": "safel2singleton",
    "safeproxyfactory": "proxyfactory", "proxyfactory": "proxyfactory",
    "compatibilityfallbackhandler": "fallbackhandler", "fallbackhandler": "fallbackhandler",
    "multisend": "multisend", "multisendcallonly": "multisendcallonly",
    "signmessagelib": "signmessagelib", "createcall": "createcall", "simulatetxaccessor": "simulatetxaccessor",
  };
  return aliases[v] ?? v;
};

/** Extract only structurally labelled Safe codeHash records; path names are intentionally irrelevant. */
export function parseSafeCodeHashOccurrence(text: string, offset: number, candidateValue: string): SafeCodeHashOccurrence | null {
  const lineStart = text.lastIndexOf("\n", offset) + 1;
  const lineEndAt = text.indexOf("\n", offset);
  const line = text.slice(lineStart, lineEndAt < 0 ? text.length : lineEndAt).replace(/\r$/, "");
  const candidate = candidateValue.replace(/^0x/i, "");
  if (!/^[0-9a-fA-F]{64}$/.test(candidate)) return null;

  // JSON entry: codeHash must be an actual property alongside an address in a named contract object.
  if (/"codeHash"\s*:/.test(line)) {
    try {
      const root = JSON.parse(text) as { contracts?: Record<string, { address?: string; codeHash?: string }> };
      for (const [contract, item] of Object.entries(root.contracts ?? {})) {
        if (item?.address && item.codeHash && normHash(item.codeHash) === normHash(candidate)) {
          return { format: "json", contract, address: item.address, codeHash: candidate, field: "contracts.*.codeHash" };
        }
      }
    } catch { return null; }
    return null;
  }

  // Markdown: require a table header with named Contract, Address and codeHash columns, then parse that exact column.
  const lines = text.split(/\r?\n/);
  const lineIndex = text.slice(0, offset).split("\n").length - 1;
  let headerIndex = -1;
  for (let i = lineIndex - 1; i >= 0; i--) {
    if (!lines[i].trim().startsWith("|")) break;
    if (/\bcodeHash\b/i.test(lines[i]) && /\b(?:address|direcci[oó]n)\b/i.test(lines[i]) && /\bcontr(?:act|ato)\b/i.test(lines[i])) { headerIndex = i; break; }
  }
  if (headerIndex < 0) return null;
  const headers = lines[headerIndex].split("|").slice(1, -1).map(norm);
  const cells = line.split("|").slice(1, -1).map(norm);
  const hashCol = headers.findIndex((h) => h === "codehash");
  const addressCol = headers.findIndex((h) => h === "address" || h === "dirección" || h === "direccion");
  const contractCol = headers.findIndex((h) => /^(contract|contrato)$/.test(h));
  if (hashCol < 0 || addressCol < 0 || contractCol < 0 || cells.length !== headers.length || normHash(cells[hashCol]) !== normHash(candidate)) return null;
  return { format: "markdown", contract: cells[contractCol], address: cells[addressCol], codeHash: candidate, field: "table.codeHash" };
}

/** Classifies only exact chain/version/address/contract/hash matches to the trusted registry. */
export function classifySafeCodeHash(
  occurrence: SafeCodeHashOccurrence | null,
  records: readonly SafeCodeHashRecord[],
): SafeCodeHashRecord | null {
  if (!occurrence || !/^([0-9a-f]{64}|0x[0-9a-f]{64})$/i.test(occurrence.codeHash)) return null;
  return records.find((r) =>
    r.chainId === 80002 && r.version === "1.4.1" &&
    normContract(r.contract) === normContract(occurrence.contract) &&
    r.address.toLowerCase() === occurrence.address.toLowerCase() &&
    normHash(r.codeHash) === normHash(occurrence.codeHash)) ?? null;
}
