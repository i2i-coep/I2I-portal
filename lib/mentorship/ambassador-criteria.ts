// Real 5 Ambassador criteria, fixed every meet — from last year's reference
// sheet (INN202507.xlsx, "Grading parameters" tab, "Grading Sheet for
// Ambassador" block), unlike the mentor's, which change per meet.
//
// Lives in a plain (non "use client") module so Server Components can import
// it directly — components/mentorship/ambassador-score-modal.tsx re-exports
// this for its own client-side use, but a Server Component must import from
// here, not from that "use client" file, or Next's RSC bundler throws.
export const AMBASSADOR_SCORE_CRITERIA = [
  { key: "ambassador_score_criterion_1", label: "Punctuality in Joining Meetings" },
  { key: "ambassador_score_criterion_2", label: "Active Participation in Meetings" },
  { key: "ambassador_score_criterion_3", label: "Equal Contribution During Discussions" },
  { key: "ambassador_score_criterion_4", label: "Adherence to Mentor Instructions & Inputs" },
  { key: "ambassador_score_criterion_5", label: "Meeting Discipline & Professional Conduct" },
] as const;
