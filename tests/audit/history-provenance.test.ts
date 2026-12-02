import test from "node:test";
import assert from "node:assert/strict";
import { classifySafeCodeHash, parseSafeCodeHashOccurrence, type SafeCodeHashRecord } from "../../src/security/safeCodeHash.js";
import { deriveValueHistories, type CommitSnapshot } from "../../src/security/historyProvenance.js";
import { findSecretLiterals } from "../../src/security/secretLiterals.js";

const hash = "a".repeat(64);
const records: SafeCodeHashRecord[] = [{ chainId: 80002, version: "1.4.1", contract: "SafeL2", address: "0x1111111111111111111111111111111111111111", codeHash: hash }];

test("Safe codehash accepts an exact public registry record in a labelled Markdown table", () => {
  const text = `| Contract | Address | codeHash |\n|---|---|---|\n| SafeL2 | \`0x1111111111111111111111111111111111111111\` | \`${hash}\` |`;
  const offset = text.indexOf(hash);
  const occurrence = parseSafeCodeHashOccurrence(text, offset, hash);
  assert.ok(occurrence);
  assert.deepEqual(classifySafeCodeHash(occurrence, records), records[0]);
});

test("Safe codehash parses the Spanish address header used by the lab plan", () => {
  const text = `| Contrato | Dirección | codeHash |\n|---|---|---|\n| SafeL2 | \`${records[0].address}\` | \`${hash}\` |`;
  const occurrence = parseSafeCodeHashOccurrence(text, text.indexOf(hash), hash);
  assert.ok(occurrence);
  assert.deepEqual(classifySafeCodeHash(occurrence, records), records[0]);
});

test("Safe codehash accepts a labelled JSON codeHash with the registered address", () => {
  const text = JSON.stringify({ contracts: { SafeL2: { address: records[0].address, codeHash: hash } } });
  const offset = text.indexOf(hash);
  const occurrence = parseSafeCodeHashOccurrence(text, offset, hash);
  assert.ok(occurrence);
  assert.deepEqual(classifySafeCodeHash(occurrence, records), records[0]);
});

test("arbitrary hex in a Markdown row cannot inherit a Safe codehash classification", () => {
  const arbitrary = "b".repeat(64);
  const text = `| Contract | Address | codeHash |\n|---|---|---|\n| SafeL2 | \`0x1111111111111111111111111111111111111111\` | \`${arbitrary}\` |`;
  const occurrence = parseSafeCodeHashOccurrence(text, text.indexOf(arbitrary), arbitrary);
  assert.equal(classifySafeCodeHash(occurrence, records), null);
});

test("a generic Markdown row, wrong address, wrong version, or malformed value is not public Safe evidence", () => {
  const arbitrary = "c".repeat(64);
  const generic = `| label | bytes |\n|---|---|\n| foo | ${arbitrary} |`;
  assert.equal(parseSafeCodeHashOccurrence(generic, generic.indexOf(arbitrary), arbitrary), null);
  const validShape = { format: "markdown" as const, contract: "SafeL2", address: "0x2222222222222222222222222222222222222222", codeHash: hash, field: "table.codeHash" };
  assert.equal(classifySafeCodeHash(validShape, records), null);
  assert.equal(classifySafeCodeHash({ ...validShape, address: records[0].address }, [{ ...records[0], version: "1.5.0" }]), null);
  assert.equal(classifySafeCodeHash({ ...validShape, address: records[0].address, codeHash: "xyz" }, records), null);
});

test("history separates first appearance, persistence, blob modification and disappearance", () => {
  const snapshots: CommitSnapshot[] = [
    { commit: "a", parents: [], occurrences: [{ valueId: "v1", path: "a.txt", blob: "blob1", line: 2 }] },
    { commit: "b", parents: ["a"], occurrences: [{ valueId: "v1", path: "a.txt", blob: "blob1", line: 2 }] },
    { commit: "c", parents: ["b"], occurrences: [{ valueId: "v1", path: "a.txt", blob: "blob2", line: 4 }] },
    { commit: "d", parents: ["c"], occurrences: [] },
  ];
  const [history] = deriveValueHistories(snapshots);
  assert.equal(history.firstCommit, "a");
  assert.deepEqual(history.presentInCommits, ["a", "b", "c"]);
  assert.deepEqual(history.events.map((e) => e.kind), ["FIRST_APPEARANCE", "PERSISTED", "MODIFIED_BLOB", "REMOVED_FROM_HISTORY"]);
  assert.deepEqual(history.appearances.map((a) => [a.commit, a.path, a.blob, a.line]), [["a", "a.txt", "blob1", 2], ["b", "a.txt", "blob1", 2], ["c", "a.txt", "blob2", 4]]);
});

test("history records path migration as disappearance and path addition", () => {
  const snapshots: CommitSnapshot[] = [
    { commit: "a", parents: [], occurrences: [{ valueId: "v1", path: "old", blob: "blob1", line: 1 }] },
    { commit: "b", parents: ["a"], occurrences: [{ valueId: "v1", path: "new", blob: "blob2", line: 3 }] },
  ];
  const [history] = deriveValueHistories(snapshots);
  assert.deepEqual(history.events.map((e) => e.kind), ["FIRST_APPEARANCE", "ADDED_AT_PATH", "DISAPPEARED_FROM_PATH"]);
});

test("history distinguishes removal followed by a later reappearance", () => {
  const snapshots: CommitSnapshot[] = [
    { commit: "a", parents: [], occurrences: [{ valueId: "v1", path: "a", blob: "blob1", line: 1 }] },
    { commit: "b", parents: ["a"], occurrences: [] },
    { commit: "c", parents: ["b"], occurrences: [{ valueId: "v1", path: "a", blob: "blob2", line: 2 }] },
  ];
  const [history] = deriveValueHistories(snapshots);
  assert.deepEqual(history.events.map((e) => e.kind), ["FIRST_APPEARANCE", "REMOVED_FROM_HISTORY", "REAPPEARED_AFTER_REMOVAL"]);
});

test("history with an unavailable parent does not claim a verified first commit", () => {
  const [history] = deriveValueHistories([
    { commit: "child", parents: ["missing-parent"], occurrences: [{ valueId: "v1", path: "a", blob: "blob1", line: 1 }] },
  ]);
  assert.equal(history.firstCommit, null);
  assert.equal(history.ancestryComplete, false);
  assert.equal(history.events[0].kind, "FIRST_APPEARANCE_UNVERIFIED");
});

test("credential literal detector finds key assignments without treating Spanish prose labels as credentials", () => {
  assert.deepEqual(findSecretLiterals("- Auditoría de secretos: `docs/SECRET_HISTORY_AUDIT.md`."), []);
  assert.deepEqual(findSecretLiterals('return statuses.length ? "PASS" : "throwaway-example-value";'), []);
  assert.equal(findSecretLiterals('LAB_PASSPHRASE="throwaway-example-value"').length, 1);
  assert.equal(findSecretLiterals('{ "password": "throwaway-example-value" }').length, 1);
});
