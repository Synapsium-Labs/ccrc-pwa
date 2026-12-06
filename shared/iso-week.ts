// The ISO week of a wall time, in UTC: the one copy the server and the console import (auto-start PR 4, D-9444, review 5093
// CF5). Ring L0, the clock and schedule kernel (K): it imports nothing, so the PWA bundles it. The server reads it through
// `server/src/time/rules.ts`, which re-exports it for the lanes keyed on a week (the replay quiz, the label queue); the console
// reads its key (`pwa/src/overlord/consentWords.ts#isoWeekOf`). The weekly runner's `weekKeyOf`
// (`deploy/history-quiz-unattended.mjs`) is the one copy apart, since the runner bundles no TypeScript; the cadence census
// (`server/test/census-w8/cadence.test.ts`) holds the two equal.

/** The ISO week a wall time falls in, in UTC (slug quiz-week-is-utc: the Settings time zone ships in W1), as `YYYY-Www`, and
 *  the ms of its Monday 00:00 UTC. One week for every lane keyed on it (the replay quiz, the label queue) and for the console. */
export function utcIsoWeek(now: number): { readonly key: string; readonly start: number } {
  const d = new Date(now);
  const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const dow = (d.getUTCDay() + 6) % 7;                      // Monday 0 .. Sunday 6
  const start = midnight - dow * 86_400_000;
  const thursday = new Date(start + 3 * 86_400_000);        // the ISO year is the year of the week's Thursday
  const year = thursday.getUTCFullYear();
  const dayOfYear = (thursday.getTime() - Date.UTC(year, 0, 1)) / 86_400_000;   // whole days: both are UTC midnights
  const week = 1 + Math.floor(dayOfYear / 7);
  return { key: `${year}-W${String(week).padStart(2, '0')}`, start };
}
