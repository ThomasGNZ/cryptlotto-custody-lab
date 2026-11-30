/** Registry of throwaway lab secrets so reports/evidence can be scanned and refused if they leak one. */
const secrets = new Set<string>();

export function registerSecret(s: string): void {
  if (s && s.length >= 16) secrets.add(s.toLowerCase());
}

export function containsSecret(text: string): boolean {
  const t = text.toLowerCase();
  for (const s of secrets) if (t.includes(s)) return true;
  return false;
}

export function assertNoSecrets(text: string, where: string): void {
  if (containsSecret(text)) throw new Error(`[SECRETS] refusing to write ${where}: contains a registered lab secret`);
}

/**
 * RPC URLs often carry API keys in the path or query (https://host/v2/<KEY>). Reduce every URL to scheme+host
 * before text is stored in evidence or logs.
 */
export function redactUrls(text: string): string {
  return text.replace(/\bhttps?:\/\/[^\s"'<>)\]]+/gi, (m) => {
    try {
      const u = new URL(m);
      return `${u.protocol}//${u.host}/[redacted]`;
    } catch {
      return "[redacted-url]";
    }
  });
}
