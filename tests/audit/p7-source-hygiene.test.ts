/** Source hygiene: tooling accidents (e.g. "\b" turned into a literal backspace inside a regex) silently break checks. */
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const tracked = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: ROOT, encoding: "utf8" })
  .split("\n").filter((f) => /\.(ts|sol|md|json|toml|txt)$/.test(f) && !/^(node_modules|out|cache|lib)\//.test(f) && !f.startsWith("fixtures/") && f !== "package-lock.json");

describe("P7 source hygiene", () => {
  it("no tracked source/doc file contains control characters other than tab, LF and CR", () => {
    const bad: string[] = [];
    for (const f of tracked) {
      const t = readFileSync(ROOT + f, "utf8");
      // eslint-disable-next-line no-control-regex
      const m = t.match(/[\x00-\x08\x0b\x0c\x0e-\x1f]/);
      if (m) bad.push(`${f} (U+${m[0].charCodeAt(0).toString(16).padStart(4, "0")})`);
    }
    expect(bad).toEqual([]);
  });
});
