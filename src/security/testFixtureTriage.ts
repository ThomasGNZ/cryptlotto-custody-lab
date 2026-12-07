export interface LiteralOccurrence {
  detector: string;
  classification: string;
  path: string;
  valueDigest: string;
}

/**
 * A review-diff occurrence may inherit a disposable-test classification only when its full SHA-256
 * exactly matches a test-only credential fixture and every occurrence of that digest is either that
 * test fixture or the review diff itself. The digest is used in memory and must not be emitted.
 */
export function isMirroredThrowawayFixture(target: LiteralOccurrence, all: LiteralOccurrence[]): boolean {
  const artifactPaths = new Set(["review/REMEDIATION_DIFF.patch", "(unreachable/deleted blob)"]);
  if (target.detector !== "credential-literal" || target.classification !== "REVIEW" || !artifactPaths.has(target.path)) return false;
  const matches = all.filter((o) => o.detector === target.detector && o.valueDigest === target.valueDigest);
  const testMatches = matches.filter((o) => /^(tests?|test)\//.test(o.path) && o.classification === "THROWAWAY_TEST_CREDENTIAL");
  return testMatches.length > 0 && matches.every((o) =>
    (/^(tests?|test)\//.test(o.path) && o.classification === "THROWAWAY_TEST_CREDENTIAL") || (o.classification === "REVIEW" && artifactPaths.has(o.path)),
  );
}
