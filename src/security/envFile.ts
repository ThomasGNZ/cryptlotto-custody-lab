import { existsSync, readFileSync } from "node:fs";
import { parse } from "dotenv";
import { KeyPolicyError } from "./keys.js";

/** Variables that must never come from a file (secrets belong to the process environment, entered at run time). */
const FORBIDDEN_IN_FILE = /(PRIVATE_?KEY|MNEMONIC|SEED_?PHRASE|SECRET_?KEY|RECOVERY_?PHRASE|WALLET_?KEY|SIGNER_?KEY|KEYSTORE_PASSPHRASE|PASSPHRASE|PASSWORD)/i;

/**
 * Loads a `.env` file WITHOUT dotenv's auto-injection: refuses the file entirely if it defines any raw key,
 * seed phrase or passphrase (those would sit in clear text on disk beside the encrypted keystores, defeating them).
 * Existing process variables win over file values. Returns the names that were set.
 */
export function loadDotEnvSafely(path = ".env", env: Record<string, string | undefined> = process.env): string[] {
  if (!existsSync(path)) return [];
  const parsed = parse(readFileSync(path, "utf8"));
  const bad = Object.keys(parsed).filter((k) => FORBIDDEN_IN_FILE.test(k) && parsed[k]);
  if (bad.length) {
    throw new KeyPolicyError(
      `${path} defines ${bad.join(", ")}. Secrets must not live in .env: remove them and pass the passphrase only via the process environment at run time.`,
    );
  }
  const set: string[] = [];
  for (const [k, v] of Object.entries(parsed)) {
    if (env[k] === undefined) {
      env[k] = v;
      set.push(k);
    }
  }
  return set;
}
