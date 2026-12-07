import test from "node:test";
import assert from "node:assert/strict";
import { classifySafeCodeHash, parseSafeCodeHashOccurrence, type SafeCodeHashRecord } from "../../src/security/safeCodeHash.js";
import { deriveValueHistories, type CommitSnapshot } from "../../src/security/historyProvenance.js";
import { findSecretLiterals } from "../../src/security/secretLiterals.js";
import { isMirroredThrowawayFixture } from "../../src/security/testFixtureTriage.js";
import { classifyToolHashEvidence } from "../../src/security/toolHashEvidence.js";
import { assessMythrilExecution } from "../../src/security/mythrilExecution.js";
import { createHash } from "node:crypto";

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
  assert.deepEqual(history.firstCommits, ["a"]);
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
  assert.deepEqual(history.firstCommits, ["a"]);
});

test("independent branches record multiple first introductions regardless of snapshot order", () => {
  const snapshots: CommitSnapshot[] = [
    { commit: "root", parents: [], occurrences: [] },
    { commit: "branch-b", parents: ["root"], occurrences: [{ valueId: "v1", path: "b", blob: "blob-b", line: 1 }] },
    { commit: "branch-a", parents: ["root"], occurrences: [{ valueId: "v1", path: "a", blob: "blob-a", line: 1 }] },
  ];
  const [history] = deriveValueHistories(snapshots);
  assert.equal(history.firstCommit, null);
  assert.deepEqual(history.firstCommits, ["branch-a", "branch-b"]);
  assert.deepEqual(history.events.map((e) => e.kind), ["FIRST_APPEARANCE", "FIRST_APPEARANCE"]);
  assert.deepEqual(history.events.map((e) => e.parents), [["root"], ["root"]]);
});

test("a value introduced on one branch is not inferred present on a sibling branch", () => {
  const snapshots: CommitSnapshot[] = [
    { commit: "root", parents: [], occurrences: [] },
    { commit: "branch-b", parents: ["root"], occurrences: [] },
    { commit: "branch-a", parents: ["root"], occurrences: [{ valueId: "v1", path: "a", blob: "blob-a", line: 1 }] },
  ];
  const [history] = deriveValueHistories(snapshots);
  assert.equal(history.firstCommit, "branch-a");
  assert.deepEqual(history.firstCommits, ["branch-a"]);
  assert.deepEqual(history.presentInCommits, ["branch-a"]);
  assert.deepEqual(history.events.map((e) => e.kind), ["FIRST_APPEARANCE"]);
});

test("merge inherits a value present in one parent without inventing a new introduction", () => {
  const snapshots: CommitSnapshot[] = [
    { commit: "root", parents: [], occurrences: [] },
    { commit: "branch-a", parents: ["root"], occurrences: [{ valueId: "v1", path: "a", blob: "blob-a", line: 1 }] },
    { commit: "branch-b", parents: ["root"], occurrences: [] },
    { commit: "merge", parents: ["branch-a", "branch-b"], occurrences: [{ valueId: "v1", path: "a", blob: "blob-a", line: 1 }] },
  ];
  const [history] = deriveValueHistories(snapshots);
  assert.equal(history.firstCommit, "branch-a");
  assert.deepEqual(history.firstCommits, ["branch-a"]);
  assert.equal(history.events.at(-1)?.kind, "PERSISTED");
  assert.deepEqual(history.events.at(-1)?.parents, ["branch-a", "branch-b"]);
  assert.equal(history.presentInCommits.includes("branch-b"), false);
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
  assert.deepEqual(history.firstCommits, []);
  assert.equal(history.ancestryComplete, false);
  assert.equal(history.events[0].kind, "FIRST_APPEARANCE_UNVERIFIED");
  assert.deepEqual(history.events[0].parents, ["missing-parent"]);
});

test("an unrelated missing parent does not make this value's ancestry incomplete", () => {
  const [history] = deriveValueHistories([
    { commit: "unrelated-orphan", parents: ["missing-unrelated-parent"], occurrences: [] },
    { commit: "value-root", parents: [], occurrences: [{ valueId: "v1", path: "a", blob: "blob1", line: 1 }] },
  ]);
  assert.equal(history.ancestryComplete, true);
  assert.equal(history.firstCommit, "value-root");
  assert.deepEqual(history.firstCommits, ["value-root"]);
  assert.equal(history.events[0].kind, "FIRST_APPEARANCE");
});

test("credential literal detector finds key assignments without treating Spanish prose labels as credentials", () => {
  assert.deepEqual(findSecretLiterals("- Auditoría de secretos: `docs/SECRET_HISTORY_AUDIT.md`."), []);
  assert.deepEqual(findSecretLiterals('return statuses.length ? "PASS" : "throwaway-example-value";'), []);
  assert.equal(findSecretLiterals('LAB_PASSPHRASE="throwaway-example-value"').length, 1);
  assert.equal(findSecretLiterals('{ "password": "throwaway-example-value" }').length, 1);
});

test("review diff literal is downgraded only when the exact full digest is confined to test fixtures and that diff", () => {
  const testFixture = { detector: "credential-literal", classification: "THROWAWAY_TEST_CREDENTIAL", path: "tests/security/keygen-runtime.test.ts", valueDigest: "full-digest-a" };
  const diff = { detector: "credential-literal", classification: "REVIEW", path: "review/REMEDIATION_DIFF.patch", valueDigest: "full-digest-a" };
  assert.equal(isMirroredThrowawayFixture(diff, [testFixture, diff]), true);
  assert.equal(isMirroredThrowawayFixture({ ...diff, valueDigest: "full-digest-b" }, [testFixture, diff]), false);
  assert.equal(isMirroredThrowawayFixture(diff, [testFixture, diff, { ...diff, path: "src/config.ts" }]), false);
  assert.equal(isMirroredThrowawayFixture({ ...diff, path: "src/config.ts" }, [testFixture, diff]), false);
  const orphan = { ...diff, path: "(unreachable/deleted blob)" };
  assert.equal(isMirroredThrowawayFixture(orphan, [testFixture, diff, orphan]), true);
});

test("tool image digests and structured Slither IDs are distinguished from arbitrary scalar candidates", () => {
  const digest = createHash("sha256").update("non-secret deterministic fixture").digest("hex");
  const slither = JSON.stringify({ success: true, results: { detectors: [{ id: digest, check: "calls-loop", first_markdown_element: "contracts/Test.sol#L1" }] } });
  assert.equal(classifyToolHashEvidence("evidence/reports/slither-raw.json", `        "id": "${digest}",`, digest, slither)?.classification, "ANALYZER_FINDING_ID");
  const mythril = JSON.stringify({ image: "mythril/myth:latest", image_id: `sha256:${digest}` });
  assert.equal(classifyToolHashEvidence("evidence/reports/mythril-findings.json", `  "image_id": "sha256:${digest}",`, digest, mythril)?.classification, "PUBLIC_TOOL_IMAGE_ID");
  assert.equal(classifyToolHashEvidence("evidence/reports/other.json", `  "id": "${digest}",`, digest, slither), null);
  assert.equal(classifyToolHashEvidence("evidence/reports/slither-raw.json", `  "id": "${digest}",`, digest, JSON.stringify({ success: true, results: {} })), null);
});

test("Mythril timeouts with parseable JSON remain incomplete and force a failing runner status", () => {
  assert.deepEqual(assessMythrilExecution({ spawnErrorCode: null, exitCode: 0, timedOut: true, parsed: true, hasIssuesArray: true, reportedError: false }), {
    json_valid: true, success: false, error: "EXECUTION_TIMEOUT",
  });
  assert.deepEqual(assessMythrilExecution({ spawnErrorCode: null, exitCode: 1, timedOut: false, parsed: true, hasIssuesArray: true, reportedError: false }), {
    json_valid: true, success: true, error: null,
  });
  assert.equal(assessMythrilExecution({ spawnErrorCode: null, exitCode: 0, timedOut: false, parsed: true, hasIssuesArray: false, reportedError: false }).success, false);
});
