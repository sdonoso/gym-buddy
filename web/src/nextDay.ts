import type { Routine, SessionSummary } from './api';

/** The day after the last one I finished in this routine (first day when none). */
export function nextDayIndex(routine: Routine, history: SessionSummary[]): number {
  const last = history.find((h) => h.routineName === routine.name);
  if (!last) return 0;
  const i = routine.days.findIndex((d) => d.name === last.dayName);
  return i >= 0 ? (i + 1) % routine.days.length : 0;
}

/** The routine last picked on Home (per device). */
export const LAST_ROUTINE_KEY = 'gymbuddy.lastRoutine';
