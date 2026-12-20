// Weekly date ranges for the 8 mentorship meets, anchored to the
// mentorship period's start date (phase_settings.opens_at for phase_number
// 3, "Phase 3.1 – Mentorship" — set by the Secretary from the Phase
// Engine). Week 1 = start date through start date + 6 days, Week 2 the
// next 7 days, and so on.
//
// This competition only runs in India, so every date shown here must read
// as the Secretary intended it in IST (UTC+5:30, no DST) -- regardless of
// what timezone actually evaluates this code. These components render both
// on Vercel's server (UTC by default) and in the viewer's browser (IST),
// so using the Date object's LOCAL getters/setters (getDate/setDate,
// toLocaleDateString with no explicit timeZone) would silently shift the
// calendar day depending on which environment happened to render it. Every
// calculation here instead shifts into a synthetic "IST-as-UTC" instant
// first and only ever reads it back with UTC getters, which are the same
// in every environment.

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function toIstShifted(d: Date): Date {
  return new Date(d.getTime() + IST_OFFSET_MS);
}

export function getWeekRange(startIso: string, weekNumber: number): { start: Date; end: Date } {
  const start = toIstShifted(new Date(startIso));
  const weekStart = new Date(start);
  weekStart.setUTCDate(start.getUTCDate() + (weekNumber - 1) * 7);
  const weekEnd = new Date(weekStart);
  weekEnd.setUTCDate(weekStart.getUTCDate() + 6);
  return { start: weekStart, end: weekEnd };
}

export function formatWeekRange(startIso: string, weekNumber: number): string {
  const { start, end } = getWeekRange(startIso, weekNumber);
  const fmt = (d: Date) => `${MONTH_NAMES[d.getUTCMonth()]} ${d.getUTCDate()}`;
  return `${fmt(start)} – ${fmt(end)}`;
}

// null = mentorship hasn't started yet, or we're past week 8.
export function getCurrentWeekNumber(startIso: string | null): number | null {
  if (!startIso) return null;
  const start = toIstShifted(new Date(startIso));
  const now = toIstShifted(new Date());
  const diffDays = Math.floor((now.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return null;
  const week = Math.floor(diffDays / 7) + 1;
  return week >= 1 && week <= 8 ? week : null;
}
