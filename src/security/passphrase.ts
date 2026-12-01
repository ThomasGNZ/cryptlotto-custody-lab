import { createInterface } from "node:readline";
import { Writable, type Readable } from "node:stream";
import { assertPassphraseAcceptable, KeyPolicyError } from "./keys.js";
import { registerSecret } from "./secrets.js";

export const PASSPHRASE_ENV = "LAB_KEYSTORE_PASSPHRASE";

export interface PassphraseOptions {
  prompt?: string;
  /** Ask twice and require both entries to match (used when CREATING a keystore). */
  confirm?: boolean;
  input?: Readable;
  output?: Writable | NodeJS.WriteStream;
  env?: Record<string, string | undefined>;
  /** Force interactive (prompt) mode even when `input` is not a TTY: tests only. */
  interactive?: boolean;
}

/**
 * Reads `prompts.length` lines from `input` WITHOUT echoing them (one readline interface for all of them, so piped
 * input that already contains several lines is not lost). Prompts go to `output`; typed text never does.
 */
function readHiddenLines(input: Readable, output: { write: (s: string) => unknown }, prompts: string[], terminal: boolean): Promise<string[]> {
  return new Promise((resolve, reject) => {
    let muted = false;
    const sink = new Writable({ write(chunk, _enc, cb) { if (!muted) output.write(chunk.toString()); cb(); } });
    const rl = createInterface({ input, output: sink, terminal });
    const answers: string[] = [];
    let done = false;
    const ask = () => { muted = false; output.write(prompts[answers.length]); muted = true; };
    rl.on("line", (line) => {
      if (done) return;
      answers.push(line.replace(/\r$/, ""));
      muted = false;
      output.write("\n");
      if (answers.length === prompts.length) { done = true; rl.close(); resolve(answers); } else ask();
    });
    rl.on("close", () => { if (!done) { done = true; reject(new KeyPolicyError("input closed before a passphrase was entered")); } });
    ask();
  });
}

/**
 * Obtains the keystore passphrase AT RUN TIME:
 *  - interactive terminal: hidden prompt (the environment variable is IGNORED, and removed);
 *  - no terminal (CI, child processes, tests): LAB_KEYSTORE_PASSPHRASE from the process environment.
 * In both cases the variable is deleted from this process's environment BEFORE anything else can fail, so child
 * processes cannot inherit it; the value is registered for redaction and validated against the passphrase policy.
 * It is never written to a file, evidence record or log by this module.
 */
export async function readPassphrase(o: PassphraseOptions = {}): Promise<string> {
  const env = o.env ?? process.env;
  const input = o.input ?? process.stdin;
  const output = o.output ?? process.stderr; // prompts on stderr: stdout stays clean for machine-readable output
  const isTty = Boolean((input as { isTTY?: boolean }).isTTY);
  const interactive = o.interactive ?? isTty;
  const fromEnv = env[PASSPHRASE_ENV];
  delete env[PASSPHRASE_ENV]; // scrub first: even a refused/empty value must not linger for child processes
  let pass: string | undefined;
  if (interactive) {
    const prompts = [o.prompt ?? "Keystore passphrase: ", ...(o.confirm ? ["Repeat passphrase: "] : [])];
    const answers = await readHiddenLines(input, output, prompts, isTty);
    if (o.confirm && answers[0] !== answers[1]) throw new KeyPolicyError("the two passphrase entries do not match");
    pass = answers[0];
  } else {
    pass = fromEnv;
    if (!pass) throw new KeyPolicyError(`no interactive terminal and ${PASSPHRASE_ENV} is not set; refusing to continue without a passphrase`);
  }
  assertPassphraseAcceptable(pass);
  registerSecret(pass);
  return pass;
}
