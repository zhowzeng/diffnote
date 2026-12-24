// Picking a Commit Range out of the commits on offer (docs/adr/0022). `commits` is always
// newest first, the way listCommits returns them.

import type { Commit, CommitRange } from './ipc';

/** The range between two listed commits, whichever of them is the older. */
export function rangeBetween(commits: Commit[], a: string, b: string): CommitRange {
  const at = (id: string) => commits.findIndex((c) => c.id === id);
  return at(a) > at(b) ? { oldest: a, newest: b } : { oldest: b, newest: a };
}

/** The commits a range covers, or none when either end isn't listed. */
export function commitsIn(commits: Commit[], range: CommitRange): Commit[] {
  const newest = commits.findIndex((c) => c.id === range.newest);
  const oldest = commits.findIndex((c) => c.id === range.oldest);
  return newest === -1 || oldest === -1 ? [] : commits.slice(newest, oldest + 1);
}

const UNITS = [
  ['year', 365 * 86400],
  ['month', 30 * 86400],
  ['day', 86400],
  ['hour', 3600],
  ['minute', 60],
] as const;

// English whatever the system's language, like the rest of the UI.
const format = new Intl.RelativeTimeFormat('en');

/** How long before `now` a commit was made, both in seconds since the Unix epoch. */
export function relativeTime(at: number, now = Date.now() / 1000): string {
  const ago = now - at;
  for (const [unit, seconds] of UNITS) {
    if (ago >= seconds) return format.format(-Math.floor(ago / seconds), unit);
  }
  return 'just now';
}
