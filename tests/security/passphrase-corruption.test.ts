import { describe, it, expect } from "vitest";
import { PassThrough, Writable } from "node:stream";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { KeyPolicyError, createLabKeystore, loadLabKeystore, readManifest } from "../../src/security/keys.js";
import { PASSPHRASE_ENV, readPassphrase } from "../../src/security/passphrase.js";
import { containsSecret } from "../../src/security/secrets.js";

const GOOD = "Runtime-Prompt#Passphrase-2026-Hv4";
const capture = () => { let text = ""; const out = new Writable({ write(c, _e, cb) { text += c.toString(); cb(); } }); return { out, get text() { return text; } }; };
const feed = (...lines: string[]) => { const s = new PassThrough(); s.end(lines.map((l) => l + "\n").join("")); return s; };

describe("R1 passphrase is requested at run time and never persisted", () => {
  it("interactive mode: prompts on the output stream, never echoes the typed text, ignores and removes the environment variable", async () => {
    const o = capture();
    const env: Record<string, string | undefined> = { [PASSPHRASE_ENV]: "Environment-Value#2026-IGNORED-Qq1" };
    const p = await readPassphrase({ input: feed(GOOD), output: o.out, env, interactive: true, prompt: "Pass: " });
    expect(p).toBe(GOOD);
    expect(o.text).toContain("Pass: ");
    expect(o.text).not.toContain(GOOD);
    expect(env[PASSPHRASE_ENV]).toBeUndefined(); // scrubbed: children cannot inherit it
    expect(containsSecret(GOOD)).toBe(true); // registered for redaction
  });
  it("creation mode asks twice and refuses a mismatch", async () => {
    const o = capture();
    await expect(readPassphrase({ input: feed(GOOD, GOOD + "x"), output: o.out, env: {}, interactive: true, confirm: true })).rejects.toThrow(/do not match/);
    expect(o.text).not.toContain(GOOD);
    await expect(readPassphrase({ input: feed(GOOD, GOOD), output: capture().out, env: {}, interactive: true, confirm: true })).resolves.toBe(GOOD);
  });
  it("non-interactive: uses the environment variable only when there is no terminal, then removes it; fails closed when absent", async () => {
    const env: Record<string, string | undefined> = { [PASSPHRASE_ENV]: GOOD };
    expect(await readPassphrase({ input: new PassThrough(), output: capture().out, env, interactive: false })).toBe(GOOD);
    expect(env[PASSPHRASE_ENV]).toBeUndefined();
    await expect(readPassphrase({ input: new PassThrough(), output: capture().out, env: {}, interactive: false })).rejects.toThrow(/not set/);
  });
  it("weak, placeholder or empty passphrases are refused in both modes and the variable is still scrubbed", async () => {
    for (const bad of ["short", "changeme-changeme-123!", ""]) {
      const env: Record<string, string | undefined> = { [PASSPHRASE_ENV]: bad };
      await expect(readPassphrase({ input: new PassThrough(), output: capture().out, env, interactive: false }), bad).rejects.toThrow(KeyPolicyError);
      expect(env[PASSPHRASE_ENV]).toBeUndefined();
      await expect(readPassphrase({ input: feed(bad), output: capture().out, env: {}, interactive: true }), bad).rejects.toThrow(KeyPolicyError);
    }
  });
  it("end of input before a passphrase is entered is an error, not an empty passphrase", async () => {
    const s = new PassThrough(); s.end();
    await expect(readPassphrase({ input: s, output: capture().out, env: {}, interactive: true })).rejects.toThrow(/closed/);
  });
  it("no key file or manifest ever contains the passphrase, and the keystore code never writes it anywhere", async () => {
    const dir = mkdtempSync(join(tmpdir(), "lab-pp-"));
    await createLabKeystore({ dir, network: 80002, passphrase: GOOD, scryptN: 2 ** 10 });
    for (const f of readdirSync(dir)) expect(readFileSync(join(dir, f), "utf8").includes(GOOD), f).toBe(false);
    rmSync(dir, { recursive: true });
  });
});

describe("R2 keystore corruption is always rejected cleanly (no crash, no key material in the error)", () => {
  async function fresh() {
    const dir = mkdtempSync(join(tmpdir(), "lab-corrupt-"));
    const m = await createLabKeystore({ dir, network: 80002, passphrase: GOOD, scryptN: 2 ** 10 });
    return { dir, m, f: (n: string) => join(dir, n), orig: readFileSync(join(dir, "owner-3.json"), "utf8") };
  }
  const load = (dir: string) => loadLabKeystore({ dir, network: 80002, passphrase: GOOD, allowWeakKdf: true });
  const flip = (s: string, key: "ciphertext" | "mac") => {
    const j = JSON.parse(s);
    const v: string = j.Crypto[key];
    j.Crypto[key] = (v[0] === "a" ? "b" : "a") + v.slice(1);
    return JSON.stringify(j);
  };
  const edit = (s: string, fn: (j: any) => void) => { const j = JSON.parse(s); fn(j); return JSON.stringify(j); };

  const variants: [string, (orig: string) => string][] = [
    ["empty file", () => ""],
    ["not JSON", () => "this is not json {{{"],
    ["truncated JSON", (o) => o.slice(0, Math.floor(o.length / 2))],
    ["binary garbage", () => "\u0000\u0001\u0002��"],
    ["flipped ciphertext", (o) => flip(o, "ciphertext")],
    ["flipped MAC", (o) => flip(o, "mac")],
    ["changed version", (o) => edit(o, (j) => { j.version = 2; })],
    ["missing Crypto section", (o) => edit(o, (j) => { delete j.Crypto; })],
    ["different cipher", (o) => edit(o, (j) => { j.Crypto.cipher = "aes-256-ctr"; })],
    ["changed salt", (o) => edit(o, (j) => { j.Crypto.kdfparams.salt = "00".repeat(32); })],
    ["changed address", (o) => edit(o, (j) => { j.address = "00000000000000000000000000000000000000aa"; })],
    ["lab marker removed", (o) => edit(o, (j) => { delete j["x-lab"]; })],
  ];
  for (const [name, mutate] of variants) {
    it(`rejects: ${name}`, async () => {
      const { dir, f, orig } = await fresh();
      writeFileSync(f("owner-3.json"), mutate(orig));
      const err = (await load(dir).catch((e) => e)) as Error;
      expect(err).toBeInstanceOf(KeyPolicyError);
      expect(err.message).not.toContain(GOOD);
      expect(err.message).not.toMatch(/0x[0-9a-f]{64}/i);
      writeFileSync(f("owner-3.json"), orig);
      await expect(load(dir)).resolves.toBeDefined(); // and the pristine file still loads
      rmSync(dir, { recursive: true });
    });
  }

  it("rejects a missing key file and a corrupt or incomplete manifest", async () => {
    const { dir, f, orig, m } = await fresh();
    rmSync(f("owner-3.json"));
    await expect(load(dir)).rejects.toThrow(/missing/);
    writeFileSync(f("owner-3.json"), orig);
    writeFileSync(f("manifest.json"), "{ not json");
    await expect(load(dir)).rejects.toThrow(/unreadable|corrupt/);
    writeFileSync(f("manifest.json"), JSON.stringify({ ...m, owners: m.owners.slice(0, 4) }));
    await expect(load(dir)).rejects.toThrow(/incomplete/);
    expect(() => readManifest(dir, 80002)).toThrow(KeyPolicyError);
    rmSync(dir, { recursive: true });
  });
});
