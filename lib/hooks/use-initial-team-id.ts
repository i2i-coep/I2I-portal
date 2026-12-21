"use client";

import { useSearchParams } from "next/navigation";

// Lets a notification link (?team=<id>) pre-select the right team on a page
// that otherwise just defaults to the first one in the list -- used by the
// Mentor/Ambassador Chat and Meets pages, which share one route across all
// of a staff member's teams instead of a per-team URL.
export function useInitialTeamId(teams: { id: string }[]): string | null {
  const searchParams = useSearchParams();
  const fromUrl = searchParams.get("team");
  if (fromUrl && teams.some((t) => t.id === fromUrl)) return fromUrl;
  return teams[0]?.id ?? null;
}
