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
  path: string;
  blob: string;
  line: number;
  kind: "FIRST_APPEARANCE" | "FIRST_APPEARANCE_UNVERIFIED" | "REAPPEARED_AFTER_REMOVAL" | "ADDED_AT_PATH" | "PERSISTED" | "MODIFIED_BLOB" | "DISAPPEARED_FROM_PATH" | "REMOVED_FROM_HISTORY";
}

export interface ValueHistory {
  valueId: string;
  firstCommit: string | null;
  ancestryComplete: boolean;
  presentInCommits: string[];
  appearances: Array<{ commit: string; path: string; blob: string; line: number }>;
  events: ProvenanceEvent[];
}

/**
 * Build path-aware value history from parent-linked commit snapshots.
 * Commits must be ordered parent-before-child. The opaque valueId should be a one-way ID, never the secret itself.
 */
export function deriveValueHistories(snapshots: readonly CommitSnapshot[]): ValueHistory[] {
  const byCommit = new Map(snapshots.map((s) => [s.commit, s]));
  const values = new Set(snapshots.flatMap((s) => s.occurrences.map((o) => o.valueId)));
  const result: ValueHistory[] = [];

  for (const valueId of [...values].sort()) {
    const appearances: ValueHistory["appearances"] = [];
    const events: ProvenanceEvent[] = [];
    const presentInCommits: string[] = [];
    let firstCommit: string | null = null;
    let ancestryComplete = true;

    for (const snapshot of snapshots) {
      const current = snapshot.occurrences.filter((o) => o.valueId === valueId);
      const missingParents = snapshot.parents.filter((id) => !byCommit.has(id));
      const parents = snapshot.parents.map((id) => byCommit.get(id)).filter((p): p is CommitSnapshot => Boolean(p));
      const parentOccurrences = parents.flatMap((p) => p.occurrences.filter((o) => o.valueId === valueId));
      const parentAnywhere = parentOccurrences.length > 0;
      if (missingParents.length && (current.length > 0 || parentAnywhere)) ancestryComplete = false;
      if (current.length) {
        presentInCommits.push(snapshot.commit);
        const hasPriorOccurrence = appearances.length > 0;
        if (!parentAnywhere && firstCommit === null && missingParents.length === 0) firstCommit = snapshot.commit;
        for (const occurrence of current) {
          appearances.push({ commit: snapshot.commit, ...occurrence });
          const samePath = parentOccurrences.filter((p) => p.path === occurrence.path);
          if (!parentAnywhere && !hasPriorOccurrence && missingParents.length) events.push({ ...occurrence, commit: snapshot.commit, kind: "FIRST_APPEARANCE_UNVERIFIED" });
          else if (!parentAnywhere && !hasPriorOccurrence) events.push({ ...occurrence, commit: snapshot.commit, kind: "FIRST_APPEARANCE" });
          else if (!parentAnywhere) events.push({ ...occurrence, commit: snapshot.commit, kind: "REAPPEARED_AFTER_REMOVAL" });
          else if (samePath.length === 0) events.push({ ...occurrence, commit: snapshot.commit, kind: "ADDED_AT_PATH" });
          else if (samePath.every((p) => p.blob !== occurrence.blob)) events.push({ ...occurrence, commit: snapshot.commit, kind: "MODIFIED_BLOB" });
          else events.push({ ...occurrence, commit: snapshot.commit, kind: "PERSISTED" });
        }
      }

      for (const parentOccurrence of parentOccurrences) {
        if (!current.some((o) => o.path === parentOccurrence.path)) {
          events.push({ commit: snapshot.commit, ...parentOccurrence, kind: current.length ? "DISAPPEARED_FROM_PATH" : "REMOVED_FROM_HISTORY" });
        }
      }
    }
    result.push({ valueId, firstCommit: ancestryComplete ? firstCommit : null, ancestryComplete, presentInCommits, appearances, events });
  }
  return result;
}
