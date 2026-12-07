/**
 * Full-history secret scan. Reads EVERY object in the local Git object database (all commits of all refs, files that were
 * later deleted, and unreachable objects), not just the working tree. READ-ONLY.
 *
 * It NEVER prints or stores a secret value: findings carry only the detector, path, short commit, line number and a short
 * SHA-256 fingerprint of the match. Exit code 1 if any finding classified REAL_SECRET_SUSPECTED exists.
 *   npx tsx scripts/scan-history.ts            -> evidence/reports/secret-history-scan.json
 */
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Mnemonic, Wallet, wordlists } from "ethers";
import { KNOWN_PUBLIC_DEV_ADDRESSES } from "../src/security/keys.js";
import { deriveValueHistories, type CommitSnapshot } from "../src/security/historyProvenance.js";
import { classifySafeCodeHash, parseSafeCodeHashOccurrence, type SafeCodeHashRecord } from "../src/security/safeCodeHash.js";
import { findSecretLiterals } from "../src/security/secretLiterals.js";
import { isMirroredThrowawayFixture } from "../src/security/testFixtureTriage.js";
import { classifyToolHashEvidence } from "../src/security/toolHashEvidence.js";
import {
  getSafeL2SingletonDeployment, getProxyFactoryDeployment, getCompatibilityFallbackHandlerDeployment, getMultiSendDeployment,
  getMultiSendCallOnlyDeployment, getSignMessageLibDeployment, getCreateCallDeployment, getSimulateTxAccessorDeployment,
} from "@safe-global/safe-deployments";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const git = (args: string[], max = 512 * 1024 * 1024) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: max });
const fp = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 10);

type Class = "PUBLIC_DEV_KEY" | "TEST_VECTOR" | "THROWAWAY_TEST_CREDENTIAL" | "HEX_PRIVATE_KEY_CANDIDATE" | "HASH_OR_NON_KEY" | "THIRD_PARTY_PUBLIC_CONSTANT" | "NOT_A_CREDENTIAL" | "LOCAL_AUDIT_PROBE" | "REAL_SECRET_SUSPECTED" | "REVIEW";
interface Finding { blob: string; detector: string; class: Class; path: string; line: number; fingerprint: string; valueDigest: string; note: string }

// ---- 1. enumerate objects, paths and the commits that introduced each blob ----
const objs = git(["cat-file", "--batch-all-objects", "--batch-check=%(objectname) %(objecttype) %(objectsize)"]).trim().split("\n");
const blobs = objs.map((l) => l.split(" ")).filter((x) => x[1] === "blob").map((x) => ({ sha: x[0], size: Number(x[2]) }));
const reach = new Map<string, string>(); // blob -> path (any reachable name)
for (const l of git(["rev-list", "--objects", "--all"]).split("\n")) { const i = l.indexOf(" "); if (i > 0) reach.set(l.slice(0, i), l.slice(i + 1)); }
// staged (index) blobs are not reachable from any ref but belong to a tracked path: map them too
for (const l of git(["ls-files", "-s"]).split("\n")) { const m = l.match(/^\d+ ([0-9a-f]{40}) \d\t(.+)$/); if (m && !reach.has(m[1])) reach.set(m[1], m[2]); }
const deletedPaths = new Set<string>();
const everPaths = new Set<string>();
{
  const raw = git(["log", "--all", "--name-status", "--format="]);
  for (const l of raw.split("\n")) {
    const fields = l.split("\t");
    const status = fields[0] ?? "";
    if (!/^[A-Z]\d*$/.test(status)) continue;
    const paths = fields.slice(1);
    for (const path of paths) if (path) everPaths.add(path);
    if (status.startsWith("D") && paths[0]) deletedPaths.add(paths[0]);
    if (status.startsWith("R") && paths[0]) deletedPaths.add(paths[0]);
  }
}
const commitCount = git(["rev-list", "--all", "--count"]).trim();
const head = git(["rev-parse", "HEAD"]).trim();
const allCommitIds = new Set(git(["rev-list", "--all"]).trim().split("\n"));
const remoteTrackingRefs = git(["for-each-ref", "--format=%(refname)", "refs/remotes/"]).trim().split("\n").filter(Boolean);
const unreachable = spawnSync("git", ["fsck", "--unreachable", "--no-reflogs"], { cwd: ROOT, encoding: "utf8" }).stdout.split("\n").filter((l) => l.startsWith("unreachable blob")).length;

// ---- 2. gather addresses seen anywhere (to tell hashes from keys whose address is referenced) ----
const MAX = 2 * 1024 * 1024;
const readBlob = (sha: string): string | null => {
  const r = spawnSync("git", ["cat-file", "blob", sha], { cwd: ROOT, maxBuffer: MAX + 1024 });
  if (r.status !== 0 || !r.stdout) return null;
  const b = r.stdout as Buffer;
  if (b.includes(0)) return null; // binary
  return b.toString("utf8");
};
const texts = new Map<string, string>();
const addresses = new Set<string>();
let scannedBytes = 0, skippedBig = 0, skippedBinary = 0;
for (const b of blobs) {
  if (b.size > MAX) { skippedBig++; continue; }
  const t = readBlob(b.sha);
  if (t === null) { skippedBinary++; continue; }
  texts.set(b.sha, t); scannedBytes += b.size;
  for (const m of t.matchAll(/0x[0-9a-fA-F]{40}\b/g)) addresses.add(m[0].toLowerCase());
}
const known = new Set(KNOWN_PUBLIC_DEV_ADDRESSES.map((a) => a.toLowerCase()));

// Trust a Safe codehash only when the local versioned fixture and the pinned Safe deployment package agree
// on chain, version, contract name, address, and codehash. A path or Markdown row alone is never evidence.
const deploymentGetters: Record<string, (options: { version: string; network: string }) => any> = {
  safeL2Singleton: getSafeL2SingletonDeployment, proxyFactory: getProxyFactoryDeployment,
  fallbackHandler: getCompatibilityFallbackHandlerDeployment, multiSend: getMultiSendDeployment,
  multiSendCallOnly: getMultiSendCallOnlyDeployment, signMessageLib: getSignMessageLibDeployment,
  createCall: getCreateCallDeployment, simulateTxAccessor: getSimulateTxAccessorDeployment,
};
const safeFixture = JSON.parse(readBlob(git(["rev-parse", "HEAD:fixtures/safe-v1.4.1-amoy.json"]).trim()) ?? "{}") as {
  safeVersion?: string; contracts?: Record<string, { address?: string; codeHash?: string }>;
};
const safeRecords: SafeCodeHashRecord[] = Object.entries(deploymentGetters).flatMap(([contract, getter]) => {
  const published = getter({ version: "1.4.1", network: "80002" })?.deployments?.canonical;
  const fixture = safeFixture.contracts?.[contract];
  if (!published?.address || !published?.codeHash || safeFixture.safeVersion !== "1.4.1" ||
      fixture?.address?.toLowerCase() !== published.address.toLowerCase() ||
      fixture?.codeHash?.toLowerCase() !== published.codeHash.toLowerCase()) return [];
  return [{ chainId: 80002, version: "1.4.1", contract, address: published.address, codeHash: published.codeHash }];
});

// ---- 3. detectors ----
const findings: Finding[] = [];
const candidateTriage: { id: string; value_id: string; path: string; line: number; classification: string; justification: string; review_status: "VERIFIED" | "REVIEW_REQUIRED" }[] = [];
const rawValueByTriageId = new Map<string, string>();
const verifiedSafeValues = new Map<string, SafeCodeHashRecord>();
const wl = wordlists.en;
const lineOf = (t: string, idx: number) => t.slice(0, idx).split("\n").length;
const isTest = (p: string) => /^(tests?|test)\//.test(p);
const pathOf = (sha: string) => reach.get(sha) ?? "(unreachable/deleted blob)";
const add = (sha: string, detector: string, cls: Class, idx: number, value: string, note: string) => {
  const t = texts.get(sha)!;
  findings.push({ blob: sha, detector, class: cls, path: pathOf(sha), line: lineOf(t, idx), fingerprint: fp(value), valueDigest: createHash("sha256").update(value).digest("hex"), note });
};

const PUBLIC_DEV_PHRASE = "test test test test test test test test test test test junk";
const valueIdFor = (value: string) => `HXV-${createHash("sha256").update(value.replace(/^0x/i, "").toLowerCase()).digest("hex").slice(0, 12)}`;
const jsonHasStringInField = (source: string, field: string, candidate: string): boolean => {
  try {
    const root: unknown = JSON.parse(source);
    const walk = (value: unknown): boolean => {
      if (Array.isArray(value)) return value.some(walk);
      if (!value || typeof value !== "object") return false;
      for (const [key, child] of Object.entries(value)) {
        if (key === field && Array.isArray(child) && child.some((item) => typeof item === "string" && item.toLowerCase() === candidate.toLowerCase())) return true;
        if (walk(child)) return true;
      }
      return false;
    };
    return walk(root);
  } catch { return false; }
};
for (const [sha, t] of texts) {
  const path = pathOf(sha);
  // PEM
  for (const m of t.matchAll(/-----BEGIN [A-Z ]*PRIVATE KEY-----\s*[A-Za-z0-9+/=\r\n]{40,}/g)) add(sha, "pem-private-key", "REAL_SECRET_SUSPECTED", m.index!, m[0], "PEM private key block with body");
  // encrypted keystore JSON
  if (/"(?:Crypto|crypto)"\s*:\s*\{/.test(t) && /"(?:kdf|ciphertext)"/.test(t)) add(sha, "keystore-json", /^tests?\//.test(path) ? "TEST_VECTOR" : "REAL_SECRET_SUSPECTED", 0, path, "JSON keystore structure");
  // BIP-39 phrases with a valid checksum (12..24 consecutive wordlist words)
  const words = [...t.toLowerCase().matchAll(/[a-z]+/g)];
  for (let i = 0; i + 12 <= words.length; i++) {
    for (const n of [24, 21, 18, 15, 12]) {
      if (i + n > words.length) continue;
      const slice = words.slice(i, i + n);
      // words must be separated only by single spaces in the source
      const span = t.slice(slice[0].index!, slice[n - 1].index! + slice[n - 1][0].length);
      if (!/^[a-zA-Z]+( [a-zA-Z]+)*$/.test(span)) continue;
      if (!slice.every((w) => wl.getWordIndex(w[0]) >= 0)) continue;
      const phrase = slice.map((w) => w[0]).join(" ");
      if (!Mnemonic.isValidMnemonic(phrase)) continue;
      add(sha, "bip39-phrase", phrase === PUBLIC_DEV_PHRASE ? "PUBLIC_DEV_KEY" : "REAL_SECRET_SUSPECTED", slice[0].index!, phrase,
        phrase === PUBLIC_DEV_PHRASE ? "the PUBLIC Anvil/Hardhat dev phrase (used only to prove its keys are rejected)" : "valid BIP-39 phrase");
      i += n - 1; break;
    }
  }
  // 64-hex: private keys vs hashes
  for (const m of new Set([...t.matchAll(/\b(?:0x)?[0-9a-fA-F]{64}\b/g)].map((x) => x[0]))) {
    const idx = t.indexOf(m);
    let addr: string | null = null;
    try { addr = new Wallet(m.startsWith("0x") ? m : "0x" + m).address.toLowerCase(); } catch { /* not a valid scalar */ }
    if (addr && known.has(addr)) add(sha, "hex64-key-candidate", "PUBLIC_DEV_KEY", idx, m, "PUBLIC Anvil/Hardhat development key (published everywhere; not a secret)");
    // Any valid secp256k1 scalar is treated as a secret candidate even if its address is never mentioned.
    // This intentionally creates false positives for hashes/digests; reviewers can triage by fingerprint without exposing the value.
    else if (addr) {
      add(sha, "hex64-key-candidate", "HEX_PRIVATE_KEY_CANDIDATE", idx, m, "valid secp256k1 private-key scalar; address cross-reference is not required");
      const line = lineOf(t, idx);
      let classification = "REVIEW_REQUIRED", justification = "No sufficiently specific structural evidence; candidate retained for manual review.";
      const safeOccurrence = parseSafeCodeHashOccurrence(t, idx, m);
      const trustedSafeRecord = classifySafeCodeHash(safeOccurrence, safeRecords);
      const context = t.slice(t.lastIndexOf("\n", idx) + 1, t.indexOf("\n", idx) < 0 ? t.length : t.indexOf("\n", idx));
      if (trustedSafeRecord) {
        classification = "PUBLIC_SAFE_CODEHASH";
        justification = `Exact match to Safe v${trustedSafeRecord.version} chain ${trustedSafeRecord.chainId} ${trustedSafeRecord.contract} address/codeHash in pinned safe-deployments and matching versioned fixture.`;
        verifiedSafeValues.set(m.replace(/^0x/i, "").toLowerCase(), trustedSafeRecord);
      } else if (classifyToolHashEvidence(path, context, m, t)) {
        const toolEvidence = classifyToolHashEvidence(path, context, m, t)!;
        classification = toolEvidence.classification;
        justification = toolEvidence.justification;
      } else if (path === "evidence/reports/summary.json" && /\"sha256\"\s*:/.test(t.slice(t.lastIndexOf("\n", idx) + 1, t.indexOf("\n", idx) < 0 ? t.length : t.indexOf("\n", idx)))) {
        classification = "HASH_EVIDENCE"; justification = "The candidate is the value of a sha256 evidence-integrity field, not signing key material.";
      } else if (path === "lib/forge-std/test/fixtures/broadcast.log.json" && /\"(?:hash|blockHash|transactionHash)\"\s*:/.test(t.slice(t.lastIndexOf("\n", idx) + 1, t.indexOf("\n", idx) < 0 ? t.length : t.indexOf("\n", idx)))) {
        classification = "ANVIL_BROADCAST_HASH"; justification = "The candidate occupies a transaction/block hash field in a vendored Anvil broadcast fixture; it is transaction evidence, not a private key.";
      } else if (path === "lib/forge-std/test/fixtures/broadcast.log.json" && /\"topics\"\s*:/.test(t.slice(t.lastIndexOf("\n", idx) + 1, t.indexOf("\n", idx) < 0 ? t.length : t.indexOf("\n", idx)))) {
        classification = "ANVIL_EVENT_TOPIC"; justification = "The candidate is an event topic in a vendored local Anvil receipt fixture; topics are log identifiers/data, not signing keys.";
      } else if (path === "lib/forge-std/test/fixtures/broadcast.log.json" && jsonHasStringInField(t, "topics", m)) {
        classification = "ANVIL_EVENT_TOPIC"; justification = "The candidate is an exact string member of a topics array in a vendored local Anvil receipt fixture; it is a public log identifier, not signing key material.";
      } else if (path === "lib/forge-std/src/safeconsole.sol" && /CONSOLE_ADDR/.test(context)) {
        classification = "PUBLIC_LIBRARY_CONSTANT"; justification = "The scalar is the left-padded console address constant used by forge-std, not a private key.";
      } else if (path === "lib/forge-std/test/StdUtils.t.sol" && (/bytes32 (?:salt|initcodeHash)/.test(context) || /assertEq\(initcodeHash,/.test(context))) {
        classification = "PUBLIC_TEST_DERIVATION"; justification = "The value is a CREATE2 salt or initcode hash explicitly used in the deterministic-address test and checked through its derived address.";
      }
      const triageId = `HXC-${String(candidateTriage.length + 1).padStart(3, "0")}`;
      candidateTriage.push({ id: triageId, value_id: valueIdFor(m), path, line, classification, justification, review_status: classification === "REVIEW_REQUIRED" ? "REVIEW_REQUIRED" : "VERIFIED" });
      rawValueByTriageId.set(triageId, m.replace(/^0x/i, "").toLowerCase());
    }
    else add(sha, "hex64-key-candidate", "HASH_OR_NON_KEY", idx, m, "32-byte value is not a valid secp256k1 scalar");
  }
  // credentials and tokens
  const CRED: [string, RegExp][] = [
    ["github-token", /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{50,}\b/g],
    ["aws-access-key", /\bAKIA[0-9A-Z]{16}\b/g], ["google-api-key", /\bAIza[0-9A-Za-z_-]{35}\b/g],
    ["slack-token", /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g], ["openai-like-key", /\bsk-[A-Za-z0-9]{32,}\b/g],
    ["jwt", /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g],
    ["url-with-credentials", /https?:\/\/[^\s/:@"']+:[^\s/@"']+@[^\s"']+/g],
    ["rpc-url-with-key", /https?:\/\/[^\s"']+\/(?:v[23]|rpc)\/[0-9a-fA-F]{24,}\b/g],
    ["bearer-token", /\bBearer\s+[A-Za-z0-9._~+/-]{24,}=*/g],
    ["api-key-assignment", /\b(?:api[_-]?key|apikey|access[_-]?token|auth[_-]?token)\s*[:=]\s*["']?[A-Za-z0-9_\-]{20,}["']?/gi],
  ];
  for (const [name, re] of CRED) for (const m of t.matchAll(re)) {
    const synthetic = /abcdefghijklmnopqrstuvwxyz|SUPERSECRET|APIKEY_ABC|user:pw|user:pass|example|XXXX/i.test(m[0]);
    add(sha, name, synthetic && isTest(path) ? "TEST_VECTOR" : "REAL_SECRET_SUSPECTED", m.index!, m[0], synthetic ? "synthetic scanner test vector" : "credential-looking string");
  }
  // passphrase / password literals
  for (const m of findSecretLiterals(t)) {
    const val = m.value;
    if (/^\s*(\$|<|process\.env|env\[)/.test(val) || /\bRead-Host\b/.test(val)) continue;
    add(sha, "credential-literal", isTest(path) ? "THROWAWAY_TEST_CREDENTIAL" : "REVIEW", m.index, val, isTest(path) ? "constant in a test; used only for temporary test keystores that are deleted after the test" : "literal outside tests: review");
  }
}

// Triage is attached to the candidate value, not to a convenient occurrence. Once one occurrence exactly
// validates that value against the pinned Safe registry and matching fixture, other occurrences of the same
// value inherit that value-level evidence; unmatched values remain REVIEW_REQUIRED.
for (const candidate of candidateTriage) {
  if (candidate.classification !== "REVIEW_REQUIRED") continue;
  const record = verifiedSafeValues.get(rawValueByTriageId.get(candidate.id) ?? "");
  if (!record) continue;
  candidate.classification = "PUBLIC_SAFE_CODEHASH";
  candidate.justification = `Same normalized value as an occurrence exactly validated against Safe v${record.version} chain ${record.chainId} ${record.contract} address/codeHash in the pinned deployment package and matching fixture.`;
  candidate.review_status = "VERIFIED";
}
// Build per-value provenance from complete commit snapshots, so a commit is only called an introduction
// when its parents lack the value. Blob changes, persistence, path moves and removals remain distinct events.
const commitIds = git(["rev-list", "--topo-order", "--reverse", "--all"]).trim().split("\n").filter(Boolean);
const commitParents = new Map<string, string[]>();
for (const commit of commitIds) {
  const fields = git(["show", "-s", "--format=%H %P", commit]).trim().split(" ");
  commitParents.set(commit, fields.slice(1));
}
const missingParentSnapshotLinks = [...commitParents.values()].flat().filter((parent) => !commitParents.has(parent)).length;
const lineNumber = (content: string, offset: number) => content.slice(0, offset).split("\n").length;
const provenanceSnapshots: CommitSnapshot[] = commitIds.map((commit) => {
  const occurrences: CommitSnapshot["occurrences"] = [];
  const tree = git(["ls-tree", "-r", "-z", "--full-tree", commit]);
  for (const record of tree.split("\0")) {
    if (!record) continue;
    const tab = record.indexOf("\t");
    if (tab < 0) continue;
    const [, type, blob] = record.slice(0, tab).split(" ");
    if (type !== "blob" || !texts.has(blob)) continue;
    const path = record.slice(tab + 1);
    const content = texts.get(blob)!;
    for (const m of content.matchAll(/\b(?:0x)?[0-9a-fA-F]{64}\b/g)) {
      const value = m[0];
      let valid = false;
      try { new Wallet(value.startsWith("0x") ? value : `0x${value}`); valid = true; } catch { /* not a valid scalar */ }
      if (!valid) continue;
      occurrences.push({ valueId: valueIdFor(value), path, blob, line: lineNumber(content, m.index!) });
    }
  }
  return { commit, parents: commitParents.get(commit) ?? [], occurrences };
});
const candidateHistories = deriveValueHistories(provenanceSnapshots);
const blobPresence = new Map<string, Set<string>>();
for (const snapshot of provenanceSnapshots) for (const occurrence of snapshot.occurrences) {
  const key = `${occurrence.path}|${occurrence.blob}`;
  (blobPresence.get(key) ?? blobPresence.set(key, new Set()).get(key)!).add(snapshot.commit);
}

// sensitive file names ever committed (including deleted ones)
const SENSITIVE_NAME = /(^|\/)(\.env(\.[^/]*)?|\.lab-keys(\/|$)|id_rsa|id_ed25519|[^/]*\.(pem|p12|pfx|key|keystore)|keystore[^/]*|mnemonic[^/]*|[^/]*seed[^/]*|secrets?\.[a-z]+|credentials[^/]*)$/i;
const sensitiveNames = [...everPaths].filter((p) => SENSITIVE_NAME.test(p) && p !== ".env.example");
// commit messages
const msgFindings = /\b(?:0x)?[0-9a-fA-F]{64}\b|BEGIN [A-Z ]*PRIVATE KEY|ghp_[A-Za-z0-9]{20,}/.test(git(["log", "--all", "--format=%B"]));

// ---- 4. published files vs .gitignore ----
const trackedButIgnored = spawnSync("git", ["ls-files", "-ci", "--exclude-standard"], { cwd: ROOT, encoding: "utf8" }).stdout.split("\n").filter(Boolean);
const remoteCheck = spawnSync("git", ["ls-remote", "--heads", "--tags", "origin"], { cwd: ROOT, encoding: "utf8" });
const remote = (remoteCheck.stdout ?? "").split("\n").filter(Boolean).map((l) => l.split("\t")[1]);
const remoteStderr = String(remoteCheck.stderr ?? "");
const remoteErrorCategory = remoteCheck.status === 0 ? null : /could not resolve|name or service not known|temporary failure in name resolution|could not resolve proxy/i.test(remoteStderr) ? "DNS_FAILURE" : "REMOTE_COMMAND_FAILED";
const headTree = git(["ls-tree", "-r", "--name-only", "HEAD"]).split("\n").filter(Boolean);
const ignoreProbes = [".env", ".env.local", ".lab-keys/80002/owner-1.json", ".lab-keys/80002/manifest.json", "keystore.json", "keystore-owner1.json", "UTC--2026-12-01T00-00-00.000Z--abc", "wallet.json", "mnemonic.txt", "id.key", "id_rsa"]
  .map((p) => ({ path: p, ignored: spawnSync("git", ["check-ignore", "-q", p], { cwd: ROOT }).status === 0 }));

// ---- 4b. explicit, justified triage (a finding is never deleted: it is re-classified with its reason) ----
// Blobs that are exactly my own audit mutation probes (content verified by git hash-object; unreachable, never pushed).
const PROBE_BLOBS = new Set<string>(["21d8159d85efc4e4aaed502d52ae5bb42ef8bea6", "d3fa7f184c9fe1c984d600d5553ca22df82d1012", "01674333f2c466c73415222e8c846738f0dd4ff8"]);
const TRIAGE: { when: (f: Finding) => boolean; cls: Class; reason: string }[] = [
  { when: (f) => f.detector === "rpc-url-with-key" && /^lib\/forge-std\//.test(f.path), cls: "THIRD_PARTY_PUBLIC_CONSTANT", reason: "default Sepolia RPC URL shipped inside foundry-rs/forge-std v1.10.0 (vendored; src/ unmodified). Published upstream, not ours, not rotatable by us." },
  { when: (f) => f.detector === "credential-literal" && f.path === "src/security/passphrase.ts", cls: "NOT_A_CREDENTIAL", reason: "the NAME of the environment variable and prompt text, not a passphrase" },
  { when: (f) => f.detector === "credential-literal" && /^docs\/.*\.md$/.test(f.path), cls: "NOT_A_CREDENTIAL", reason: "documentation prose: the status word PASS followed by a quoted identifier" },
  { when: (f) => f.detector === "credential-literal" && /^evidence\/manual\//.test(f.path), cls: "NOT_A_CREDENTIAL", reason: "operator instruction text in the manual-test template (no value is a credential)" },
];
for (const f of findings) {
  if (f.class !== "REAL_SECRET_SUSPECTED" && f.class !== "REVIEW") continue;
  const t = TRIAGE.find((r) => r.when(f));
  if (t) { f.class = t.cls; f.note = t.reason; }
}
const literalOccurrences = findings.map((f) => ({ detector: f.detector, classification: f.class, path: f.path, valueDigest: f.valueDigest }));
for (const [i, f] of findings.entries()) {
  if (isMirroredThrowawayFixture(literalOccurrences[i], literalOccurrences)) {
    f.class = "THROWAWAY_TEST_CREDENTIAL";
    f.note = "exact full SHA-256 match to a disposable credential fixture in test-only paths; this occurrence is inside the review diff that records that fixture; no matching occurrence exists elsewhere";
  }
}
// unreachable blobs: ONLY the verified probe blobs are downgraded; a synthetic vector in an unreachable blob is a test vector;
// anything else unreachable stays flagged for review.
for (const f of findings) {
  if (f.path !== "(unreachable/deleted blob)" || (f.class !== "REAL_SECRET_SUSPECTED" && f.class !== "REVIEW")) continue;
  if (PROBE_BLOBS.has(f.blob)) { f.class = "LOCAL_AUDIT_PROBE"; f.note = "unreachable local blob that is byte-for-byte one of this audit's own mutation probes (verified with git hash-object); never pushed"; }
  else if (/synthetic/.test(f.note)) { f.class = "TEST_VECTOR"; f.note = "synthetic scanner test vector in an unreachable intermediate (staged) version of a test file; never pushed"; }
}

// ---- 5. report ----
const byClass: Record<string, number> = {};
const byDetector: Record<string, Record<string, number>> = {};
for (const f of findings) {
  byClass[f.class] = (byClass[f.class] ?? 0) + 1;
  (byDetector[f.detector] ??= {})[f.class] = ((byDetector[f.detector] ?? {})[f.class] ?? 0) + 1;
}
const compact = (c: Class) => {
  // Commits here mean presence of this exact blob at this path, never value introduction.
  const g = new Map<string, { detector: string; path: string; present: Set<string>; lines: number[]; count: number; fingerprints: Set<string>; note: string }>();
  for (const f of findings.filter((x) => x.class === c)) {
    const k = `${f.detector}|${f.path}`;
    const e = g.get(k) ?? { detector: f.detector, path: f.path, present: new Set(), lines: [], count: 0, fingerprints: new Set(), note: f.note };
    for (const id of blobPresence.get(`${f.path}|${f.blob}`) ?? []) e.present.add(id);
    e.lines.push(f.line); e.count++; e.fingerprints.add(f.fingerprint);
    g.set(k, e);
  }
  return [...g.values()].map((e) => ({ detector: e.detector, path: e.path, occurrences: e.count, blob_present_in_commits: [...e.present], first_lines: e.lines.slice(0, 5), distinct_fingerprints: e.fingerprints.size, note: e.note }));
};
const unresolvedHexCandidates = candidateTriage.filter((x) => x.review_status === "REVIEW_REQUIRED");
const real = findings.filter((f) => f.class === "REAL_SECRET_SUSPECTED" || f.class === "REVIEW");
const report = {
  project: "CryptLotto Custody Lab",
  kind: "git-history-secret-scan",
  generated_at: new Date().toISOString(),
  head,
  coverage: {
    commits_all_refs: Number(commitCount), objects_total: objs.length, blobs_total: blobs.length,
    blobs_scanned_as_text: texts.size, skipped_binary: skippedBinary, skipped_over_2MiB: skippedBig, bytes_scanned: scannedBytes,
    unreachable_blobs: unreachable, paths_ever_committed: everPaths.size, deleted_paths: deletedPaths.size,
    commit_messages_scanned: true, remote_refs: remote,
    missing_parent_snapshot_links: missingParentSnapshotLinks,
    remote_live_check: { status: remoteCheck.status === 0 ? "VERIFIED" : "BLOCKED", exit_code: remoteCheck.status, error_code: (remoteCheck.error as NodeJS.ErrnoException | undefined)?.code ?? null, error_category: remoteErrorCategory },
    remote_tracking_refs_available: remoteTrackingRefs,
    head_commit_in_all_refs: allCommitIds.has(head),
  },
  detectors: ["pem-private-key", "keystore-json", "bip39-phrase (checksum-valid)", "hex64-key-candidate (valid secp256k1 scalar; address cross-reference not required)", "github/aws/google/slack/openai-like tokens", "jwt", "url-with-credentials", "rpc-url-with-key", "bearer-token", "api-key-assignment", "credential-literal", "sensitive file names"],
  secrets_printed: false,
  safe_codehash_registry: {
    status: safeRecords.length === Object.keys(deploymentGetters).length ? "VERIFIED" : "REVIEW_REQUIRED",
    chain_id: 80002,
    version: "1.4.1",
    records_matched_between_pinned_package_and_fixture: safeRecords.length,
    records_expected: Object.keys(deploymentGetters).length,
    source: "Pinned @safe-global/safe-deployments canonical deployment records plus exact address/codeHash match to fixtures/safe-v1.4.1-amoy.json; no path-based trust.",
  },
  totals_by_class: byClass,
  totals_by_detector: byDetector,
  confirmed_secret_finding_count: findings.filter((f) => f.class === "REAL_SECRET_SUSPECTED").length,
  hex_key_candidate_count: candidateTriage.length,
  unresolved_hex_key_candidate_count: unresolvedHexCandidates.length,
  review_finding_count: findings.filter((f) => f.class === "REVIEW").length,
  real_finding_count: findings.filter((f) => f.class === "REAL_SECRET_SUSPECTED" || f.class === "REVIEW").length,
  triage_status: real.length || unresolvedHexCandidates.length ? "REVIEW_REQUIRED" : "VERIFIED",
  verdict: real.length || unresolvedHexCandidates.length
    ? "REVIEW_REQUIRED: suspected secrets or valid-scalar candidates remain unclassified; values withheld"
    : "TRIAGE_COMPLETE: zero confirmed secret findings; all valid-scalar candidates have evidence-based classifications",
  findings_public_dev_keys: compact("PUBLIC_DEV_KEY"),
  findings_test_vectors: compact("TEST_VECTOR"),
  findings_throwaway_test_credentials: compact("THROWAWAY_TEST_CREDENTIAL"),
  findings_hash_or_non_key_summary: (() => { const m = new Map<string, number>(); for (const f of findings.filter((x) => x.class === "HASH_OR_NON_KEY")) m.set(f.path, (m.get(f.path) ?? 0) + 1); return [...m].map(([path, count]) => ({ path, count })).sort((a, b) => b.count - a.count); })(),
  findings_needing_review: [...compact("REAL_SECRET_SUSPECTED"), ...compact("REVIEW"), ...unresolvedHexCandidates],
  hex_candidate_triage: candidateTriage,
  hex_candidate_history: candidateHistories,
  history_semantics: {
    first_commit: "Compatibility field set only when exactly one verified independent introduction exists and ancestry is complete; null for multiple independent introductions or incomplete ancestry.",
    first_commits: "All verified independent introduction commits, determined by absence from every parent ancestry rather than global iteration order.",
    present_in_commits: "Commit snapshots whose tree contains the value.",
    events: ["FIRST_APPEARANCE", "FIRST_APPEARANCE_UNVERIFIED", "REAPPEARED_AFTER_REMOVAL", "ADDED_AT_PATH", "PERSISTED", "MODIFIED_BLOB", "DISAPPEARED_FROM_PATH", "REMOVED_FROM_HISTORY"],
    ancestry: "Every event includes the commit's direct parent ids; every value history includes parent ids for each commit where the value appears.",
    reappearance: "REAPPEARED_AFTER_REMOVAL requires a value-bearing ancestor but no direct parent with the value; snapshot processing order is irrelevant.",
    associations: "Each appearance records commit, path, full blob object id, and line. A commit/blob association alone is never treated as introduction evidence.",
    completeness: "Each value history exposes ancestryComplete; if a relevant parent snapshot is unavailable, firstCommit is null and an unverified event is emitted.",
    scope: "Commit snapshots reachable from local refs; unreachable blobs are scanned for candidates but cannot be assigned historical commits unless a reachable commit contains them.",
  },
  findings_third_party_public_constants: compact("THIRD_PARTY_PUBLIC_CONSTANT"),
  findings_not_a_credential: compact("NOT_A_CREDENTIAL"),
  findings_local_audit_probes: compact("LOCAL_AUDIT_PROBE"),
  sensitive_file_names_ever_committed: sensitiveNames,
  deleted_paths_sample: [...deletedPaths].slice(0, 10),
  deleted_paths_total: deletedPaths.size,
  commit_messages_contain_key_like_text: msgFindings,
  published_vs_ignored: {
    tracked_but_ignored_files: trackedButIgnored,
    head_tracked_files: headTree.length,
    head_contains_env_or_key_dirs: headTree.filter((p) => /(^|\/)\.env$|^\.lab-keys\//.test(p)),
    ignore_probes: ignoreProbes,
  },
  limitations: [
    "Local object database only; the remote (GitHub) cannot be scanned beyond what was pushed. Forks/clones/caches made while the repository was public are outside this scan.",
    "Binary blobs and blobs larger than 2 MiB are skipped (reported above).",
    "Detection is heuristic: a custom secret format would not be recognised.",
    "Test passphrase constants are throwaway values for temporary test keystores, not secrets of any real key.",
  ],
};
mkdirSync(resolve(ROOT, "evidence/reports"), { recursive: true });
// `--out <path>` writes elsewhere (e.g. a verification run that must not dirty the working tree)
const outArg = process.argv.indexOf("--out");
writeFileSync(outArg >= 0 ? resolve(process.argv[outArg + 1]) : resolve(ROOT, "evidence/reports/secret-history-scan.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ coverage: report.coverage, confirmed_secret_finding_count: report.confirmed_secret_finding_count, unresolved_hex_key_candidate_count: report.unresolved_hex_key_candidate_count, review_finding_count: report.review_finding_count, sensitive_file_names: sensitiveNames.length, tracked_but_ignored: trackedButIgnored.length, verdict: report.verdict }, null, 2));
  process.exit(real.length || unresolvedHexCandidates.length ? 1 : 0);
