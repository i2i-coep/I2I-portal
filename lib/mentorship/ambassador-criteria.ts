// Per-week ambassador scoring criteria — the final 8-week grading
// parameters (i2i_8-Week_Grading_Parameters.xlsx, "Ambassador" sheet).
// Unlike the mentor's, these are a mix: the first 3 parameters are the
// SAME every week (punctuality, discipline, timeline adherence); the last
// 2 change weekly (one plan/progress check, one business/startup check).
// Lives in a plain (non "use client") module so Server Components can
// import it directly — components/mentorship/ambassador-score-modal.tsx
// re-exports this for its own client-side use, but a Server Component
// must import from here, not from that "use client" file, or Next's RSC
// bundler throws.

export type CriterionKey =
  | "ambassador_score_criterion_1"
  | "ambassador_score_criterion_2"
  | "ambassador_score_criterion_3"
  | "ambassador_score_criterion_4"
  | "ambassador_score_criterion_5";

export type AmbassadorCriterion = { key: CriterionKey; label: string; question?: string };

const CRITERION_KEYS: CriterionKey[] = [
  "ambassador_score_criterion_1",
  "ambassador_score_criterion_2",
  "ambassador_score_criterion_3",
  "ambassador_score_criterion_4",
  "ambassador_score_criterion_5",
];

// Same every week.
const FIXED: [string, string][] = [
  [
    "Punctuality & Attendance",
    "Did all members join on time? Who was absent? Was it informed in advance?",
  ],
  [
    "Discipline & Conduct",
    "Did the team come prepared (update, slides or demo ready)? Did every member contribute, not just the leader? Does the team reply and share updates on the group on time?",
  ],
  [
    "Timeline Adherence",
    "Which tasks were due this week as per the timeline? Are they done? Is the tracker updated? If behind, what's the catch-up plan and the new date?",
  ],
];

function week(varying: [string, string][]): AmbassadorCriterion[] {
  const all = [...FIXED, ...varying];
  return all.map(([label, question], i) => ({ key: CRITERION_KEYS[i], label, question }));
}

export const AMBASSADOR_CRITERIA_BY_TYPE: Record<string, AmbassadorCriterion[]> = {
  "Meet 1": week([
    [
      "Team Setup & Coordination",
      "Who is the point of contact for the mentor and ambassador? Is there a shared folder or tracker for tasks, files and bills? Is a weekly meeting slot fixed with the mentor?",
    ],
    [
      "Target Users (first look)",
      "Who exactly will use your product? Have you met or spoken to anyone who faces this problem?",
    ],
  ]),
  "Meet 2": week([
    [
      "Goal & Deliverables",
      "What exactly will you show at the end of Week 8 (model, working prototype, test results)? Has the mentor agreed to it, and does every member know their part?",
    ],
    [
      "1-Minute Pitch",
      "Explain the project in one minute to a non-technical person: problem, solution, who it helps. Can a member other than the leader explain it too?",
    ],
  ]),
  "Meet 3": week([
    [
      "Procurement Plan",
      "Is the list of components and materials ready, with prices and vendors? When will orders be placed so the build starts on time?",
    ],
    [
      "USP in One Line",
      "In one line, why would someone choose your solution over what's available today? Has this changed after talking to users?",
    ],
  ]),
  "Meet 4": week([
    [
      "Records & Bills",
      "Is there an expense sheet, with a bill or receipt for every purchase? Are MoMs, designs and reference files saved in the shared folder?",
    ],
    [
      "Business Idea (who pays)",
      "Who would pay for this: users, companies, institutions or the government? Roughly what price would they pay?",
    ],
  ]),
  "Meet 5": week([
    [
      "Build Updates & Support",
      "Are build photos or videos being shared on the group? Have blockers and help needed (lab access, funds, contacts) been raised early?",
    ],
    [
      "1-Minute Pitch",
      "Pitch the project again in one minute. What has changed since Week 2? Can any member answer basic questions about it?",
    ],
  ]),
  "Meet 6": week([
    [
      "Test Records",
      "Are test readings, photos and videos recorded and saved? Is there a plan and a date for the remaining tests?",
    ],
    [
      "Competitions & Opportunities",
      "Which competitions, hackathons, grants or incubators suit this project? Has the team applied to any, or planned to?",
    ],
  ]),
  "Meet 7": week([
    [
      "Final Week Readiness",
      "Who is preparing the final demo, report and presentation? Is anything at risk of not being ready by Week 8?",
    ],
    [
      "Startup Intent",
      "Does the team want to take this forward as a startup, a patent or a research paper? Who will keep working on it after the program?",
    ],
  ]),
  "Meet 8": week([
    [
      "Final Submissions",
      "Were the final report, PPT, MoMs, bills and photos submitted on time? Is the final status updated on the tracker or portal?",
    ],
    [
      "Learnings & Reflection",
      "What are the team's three biggest learnings from these 8 weeks? What would you do differently if you started again?",
    ],
  ]),
};

export function getAmbassadorCriteriaForMeetingType(meetingType: string): AmbassadorCriterion[] {
  return AMBASSADOR_CRITERIA_BY_TYPE[meetingType] ?? AMBASSADOR_CRITERIA_BY_TYPE["Meet 1"];
}
