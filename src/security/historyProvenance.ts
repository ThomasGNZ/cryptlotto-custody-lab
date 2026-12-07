export interface ValueOccurrence {
  valueId: string;
  path: string;
  blob: string;
  line: number;
}

export interface CommitSnapshot {
  commit: string;
  parents: string[];
  occurrences: ValueOccurrence[];
}

export interface ProvenanceEvent {
  commit: string;
  parents: string[];
  path: string;
  blob: string;
  line: number;
  kind: "FIRST_APPEARANCE" | "FIRST_APPEARANCE_UNVERIFIED" | "REAPPEARED_AFTER_REMOVAL" | "ADDED_AT_PATH" | "PERSISTED" | "MODIFIED_BLOB" | "DISAPPEARED_FROM_PATH" | "REMOVED_FROM_HISTORY";
}

export interface ValueHistory {
  valueId: string;
  /** Set only when exactly one verified introduction exists across the scanned commit graph. */
  firstCommit: string | null;
  /** All verified independent first introductions, including introductions on separate branches. */
  firstCommits: string[];
  ancestryComplete: boolean;
  presentInCommits: string[];
  commitParents: Array<{ commit: string; parents: string[] }>;
  appearances: Array<{ commit: string; path: string; blob: string; line: number }>;
  events: ProvenanceEvent[];
}

/**
 * Build path-aware value history from parent-linked commit snapshots.
 * Event classification follows parent ancestry, not snapshot iteration order. The opaque valueId should be a
 * one-way ID, never the secret itself.
 */
export function deriveValueHistories(snapshots: readonly CommitSnapshot[]): ValueHistory[] {
  const byCommit = new Map(snapshots.map((s) => [s.commit, s]));
  const values = new Set(snapshots.flatMap((s) => s.occurrences.map((o) => o.valueId)));
  const result: ValueHistory[] = [];

  for (const valueId of [...values].sort()) {
    const appearances: ValueHistory["appearances"] = [];
    const events: ProvenanceEvent[] = [];
    const presentInCommits: string[] = [];
    const firstCommits = new Set<string>();
    // Completeness is value-specific: an unrelated orphaned commit must not make this
    // value's provenance uncertain. Missing parents are detected while traversing the
    // ancestry of commits where this value occurs.
    let ancestryComplete = true;
    const ancestorCache = new Map<string, { hasValue: boolean; complete: boolean }>();

    const ancestryOf = (commitId: string, visiting = new Set<string>()): { hasValue: boolean; complete: boolean } => {
      const cached = ancestorCache.get(commitId);
      if (cached) return cached;
      const snapshot = byCommit.get(commitId);
      if (!snapshot || visiting.has(commitId)) return { hasValue: false, complete: false };

      const nextVisiting = new Set(visiting);
      nextVisiting.add(commitId);
      let hasValue = snapshot.occurrences.some((occurrence) => occurrence.valueId === valueId);
      let complete = true;
      for (const parentId of snapshot.parents) {
        const parentHistory = ancestryOf(parentId, nextVisiting);
        hasValue ||= parentHistory.hasValue;
        complete &&= parentHistory.complete;
      }
      const state = { hasValue, complete };
      ancestorCache.set(commitId, state);
      return state;
    };

    for (const snapshot of snapshots) {
      const current = snapshot.occurrences.filter((o) => o.valueId === valueId);
      const parents = snapshot.parents.map((id) => byCommit.get(id)).filter((p): p is CommitSnapshot => Boolean(p));
      const parentOccurrences = parents.flatMap((p) => p.occurrences.filter((o) => o.valueId === valueId));
      const valueParents = parents.filter((parent) => parent.occurrences.some((occurrence) => occurrence.valueId === valueId));
      const parentHistories = snapshot.parents.map((parentId) => ancestryOf(parentId));
      if (current.length > 0 && parentHistories.some((history) => !history.complete)) ancestryComplete = false;
      if (current.length) {
        presentInCommits.push(snapshot.commit);
        const hasParentOccurrence = valueParents.length > 0;
        const knownAncestorHasValue = parentHistories.some((history) => history.hasValue);
        const parentHistoryIncomplete = parentHistories.some((history) => !history.complete);
        for (const occurrence of current) {
          appearances.push({ commit: snapshot.commit, ...occurrence });
          const samePath = valueParents.flatMap((p) => p.occurrences).filter((p) => p.valueId === valueId && p.path === occurrence.path);
          if (!hasParentOccurrence && knownAncestorHasValue) {
            events.push({ ...occurrence, commit: snapshot.commit, parents: snapshot.parents, kind: "REAPPEARED_AFTER_REMOVAL" });
          } else if (!hasParentOccurrence && parentHistoryIncomplete) {
            events.push({ ...occurrence, commit: snapshot.commit, parents: snapshot.parents, kind: "FIRST_APPEARANCE_UNVERIFIED" });
          } else if (!hasParentOccurrence) {
            events.push({ ...occurrence, commit: snapshot.commit, parents: snapshot.parents, kind: "FIRST_APPEARANCE" });
            firstCommits.add(snapshot.commit);
          }
          else if (samePath.length === 0) events.push({ ...occurrence, commit: snapshot.commit, parents: snapshot.parents, kind: "ADDED_AT_PATH" });
          else if (samePath.every((p) => p.blob !== occurrence.blob)) events.push({ ...occurrence, commit: snapshot.commit, parents: snapshot.parents, kind: "MODIFIED_BLOB" });
          else events.push({ ...occurrence, commit: snapshot.commit, parents: snapshot.parents, kind: "PERSISTED" });
        }
      }

      for (const parentOccurrence of parentOccurrences) {
        if (!current.some((o) => o.path === parentOccurrence.path)) {
          events.push({ commit: snapshot.commit, parents: snapshot.parents, ...parentOccurrence, kind: current.length ? "DISAPPEARED_FROM_PATH" : "REMOVED_FROM_HISTORY" });
        }
      }
    }
    const verifiedFirstCommits = [...firstCommits].sort();
    result.push({
      valueId,
      firstCommit: ancestryComplete && verifiedFirstCommits.length === 1 ? verifiedFirstCommits[0] : null,
      firstCommits: verifiedFirstCommits,
      ancestryComplete,
      presentInCommits,
      commitParents: presentInCommits.map((commit) => ({ commit, parents: byCommit.get(commit)!.parents })),
      appearances,
      events,
    });
  }
  return result;
}
