export interface SecretLiteralMatch {
  index: number;
  value: string;
}

/** Find credential literals only after a key-like assignment, avoiding prose labels and file names. */
export function findSecretLiterals(text: string): SecretLiteralMatch[] {
  const prefix = String.raw`(?:[A-Za-z_][A-Za-z0-9_]*)?`;
  const key = String.raw`(?:[A-Za-z_][A-Za-z0-9_]*PASS(?:PHRASE|WORD)?[A-Za-z0-9_]*|PASS(?:PHRASE|WORD)[A-Za-z0-9_]*|${prefix}PASSWORD[A-Za-z0-9_]*|${prefix}SECRET(?:_[A-Za-z0-9_]+)?)`;
  const pattern = new RegExp(String.raw`\b["'\x60]?${key}["'\x60]?\s*[:=]\s*["'\x60]([^"'\x60\n]{10,})["'\x60]`, "gi");
  return [...text.matchAll(pattern)].map((match) => ({ index: match.index!, value: match[1] }));
}
