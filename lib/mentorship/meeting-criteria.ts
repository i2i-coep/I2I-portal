// Per-week mentor scoring criteria — the final 8-week grading parameters
// (i2i_8-Week_Grading_Parameters.xlsx, "Mentor" sheet). Each of the 8
// mentorship meets has its own 5 grading parameters, scored 0-10 each
// (50/week, 400 total) — the first parameter every week checks progress
// against the team's own timeline. `question` is the sheet's "Potential
// questions" prompt for that parameter, shown as a hint during scoring —
// not every question needs asking, only what hasn't come up already.
export const MEETING_TYPES = [
  "Meet 1",
  "Meet 2",
  "Meet 3",
  "Meet 4",
  "Meet 5",
  "Meet 6",
  "Meet 7",
  "Meet 8",
] as const;

// The sheet's own week headline + one-line purpose, for display above the
// 5 parameters — e.g. in the scoring modal's title or the Meets week card.
export const WEEK_THEMES: Record<string, { title: string; blurb: string }> = {
  "Meet 1": {
    title: "Week 1 · Kick-off: Team, Problem & Plan",
    blurb: "Icebreaker. Get to know the team, the problem they're solving and their 8-week plan.",
  },
  "Meet 2": {
    title: "Week 2 · Research & Concept",
    blurb: "Check what already exists, and whether the team's idea is clear and doable.",
  },
  "Meet 3": {
    title: "Week 3 · Users & Market",
    blurb: "See the project from the user's side: who needs it, how many, and whether it fits their need.",
  },
  "Meet 4": {
    title: "Week 4 · Design & Planning",
    blurb: "Review the design, resources, budget and risks before the build starts.",
  },
  "Meet 5": {
    title: "Week 5 · Prototype Build",
    blurb: "Mid-way check. See the prototype taking shape and how resources are being used.",
  },
  "Meet 6": {
    title: "Week 6 · Testing & Validation",
    blurb: "Check whether the prototype works and solves the problem, with evidence.",
  },
  "Meet 7": {
    title: "Week 7 · Business Potential & Scale",
    blurb: "Look beyond the prototype: who pays, what it costs at scale, and its impact.",
  },
  "Meet 8": {
    title: "Week 8 · Final Review & Pitch",
    blurb: "Compare what was delivered with the plan, see the final demo, and discuss next steps.",
  },
};

export type CriterionKey =
  | "score_criterion_1"
  | "score_criterion_2"
  | "score_criterion_3"
  | "score_criterion_4"
  | "score_criterion_5";

export type ScoreCriterion = { key: CriterionKey; label: string; question?: string };

const CRITERION_KEYS: CriterionKey[] = [
  "score_criterion_1",
  "score_criterion_2",
  "score_criterion_3",
  "score_criterion_4",
  "score_criterion_5",
];

function week(labels: [string, string][]): ScoreCriterion[] {
  return labels.map(([label, question], i) => ({ key: CRITERION_KEYS[i], label, question }));
}

export const MEETING_CRITERIA_BY_TYPE: Record<string, ScoreCriterion[]> = {
  "Meet 1": week([
    [
      "Work Plan & Timeline",
      "Walk me through your 8-week plan. What gets done each week? Where is the project today (TRL), and where will it be by Week 8? How will you track progress and keep everyone on schedule?",
    ],
    [
      "Team Skillset & Roles",
      "Does the team have the technical and business skills this project needs? Any gaps? Who owns which part of the work?",
    ],
    [
      "Problem Clarity",
      "What exact problem are you solving? Why does it matter, and how do you know it's a real problem?",
    ],
    [
      "Clarity of Vision",
      "What will the finished product look like, and what will it do? What's the one thing you want users or investors to remember about it?",
    ],
    [
      "Confidence & Commitment",
      "How confident are you in the current direction? What makes you confident? How will the team keep going through exams, internships and placements?",
    ],
  ]),
  "Meet 2": week([
    [
      "Progress vs. Timeline",
      "Quick update: what was planned this week, and what got done? What is pending or blocked, and how will you catch up? Which of last week's suggestions have you acted on?",
    ],
    [
      "Existing Solutions & Uniqueness",
      "What already exists for this problem (products, research papers, patents)? What is new or better about your approach?",
    ],
    [
      "Technical Concept",
      "How does your solution work? Explain the core idea or science behind it. What are the main parts or steps (block diagram or flowchart)?",
    ],
    [
      "Technical Feasibility",
      "Can this be built in 8 weeks with your skills and budget? What is the hardest technical part, and how will you tackle it?",
    ],
    [
      "Success Criteria",
      "What must the prototype achieve to count as a success (e.g. accuracy, efficiency, cost)? How will you measure it?",
    ],
  ]),
  "Meet 3": week([
    [
      "Progress vs. Timeline",
      "Quick update: what was planned this week, and what got done? What is pending or blocked, and how will you catch up? Which of last week's suggestions have you acted on?",
    ],
    [
      "Target Users",
      "Who exactly will use or buy this? Who will be your first users? How will you reach them?",
    ],
    [
      "User Need",
      "Have you spoken to potential users? What did you learn? How do they deal with this problem today?",
    ],
    [
      "Market Size & Opportunity",
      "Roughly how many people or organisations face this problem? Is the demand growing? Any trends working in your favour?",
    ],
    [
      "Product–Market Fit",
      "Does your solution solve what users care about most? What early signs show that users would actually want it?",
    ],
  ]),
  "Meet 4": week([
    [
      "Progress vs. Timeline",
      "Quick update: what was planned this week, and what got done? What is pending or blocked, and how will you catch up? Which of last week's suggestions have you acted on?",
    ],
    [
      "Design Readiness",
      "Is the design ready (CAD, circuit, flowchart)? Walk me through it. Will this design meet the success criteria you set in Week 2?",
    ],
    [
      "Resource Requirements",
      "What components, tools, lab access or expert help do you need? Has everything been arranged? Any long delivery times?",
    ],
    [
      "Budget Planning",
      "What is the total cost estimate? Does it fit the allotted budget? Where can you save cost without hurting the prototype?",
    ],
    [
      "Risks & Backup Plan",
      "What could stop the prototype from working or being finished on time? What's your backup if a key part fails or is delayed?",
    ],
  ]),
  "Meet 5": week([
    [
      "Progress vs. Timeline",
      "Quick update: what was planned this week, and what got done? What is pending or blocked, and how will you catch up? Which of last week's suggestions have you acted on?",
    ],
    [
      "Working Prototype",
      "What stage is the prototype at? Show what works so far. What still needs to be built or fixed?",
    ],
    [
      "Use of Resources",
      "How has the budget been spent so far? Any unexpected costs? Will you finish within budget?",
    ],
    [
      "Innovation & Problem-Solving",
      "What creative workaround or smart choice have you made so far? What was the toughest technical problem, and how did you solve it?",
    ],
    [
      "Collaboration & Communication",
      "Is the work shared fairly? Is anyone overloaded? How does the team keep everyone updated and settle disagreements?",
    ],
  ]),
  "Meet 6": week([
    [
      "Progress vs. Timeline",
      "Quick update: what was planned this week, and what got done? What is pending or blocked, and how will you catch up? Which of last week's suggestions have you acted on?",
    ],
    [
      "Proof of Concept",
      "What tests have you run, and what do the results show? Does the prototype meet the success criteria from Week 2?",
    ],
    [
      "Feedback Loops",
      "Whose feedback have you taken (users, experts, faculty)? What did you change because of it?",
    ],
    [
      "Ease of Use & Design",
      "Could a first-time user use it without help? What do they find hard? Any changes made for safety, comfort or looks?",
    ],
    [
      "Market Validation",
      "Has anyone outside the team shown interest (users, companies, labs)? What more testing is needed before real-world use?",
    ],
  ]),
  "Meet 7": week([
    [
      "Progress vs. Timeline",
      "Quick update: what was planned this week, and what got done? What is pending or blocked, and how will you catch up? Which of last week's suggestions have you acted on?",
    ],
    [
      "Monetization Strategy",
      "How could this make money: one-time sale, subscription, licensing or service? How would you check that people will actually pay for it?",
    ],
    [
      "Cost Structure",
      "Roughly what would one unit cost if you made 100 or 1,000? What are the biggest cost drivers, and how could you cut them?",
    ],
    [
      "Scalability & Replicability",
      "What would need to change to make it at scale or use it elsewhere? Which part will be hardest to scale?",
    ],
    [
      "Sustainability & Impact",
      "What impact will it have on users, society or the environment? Is it sustainable in the long run (materials, energy, cost)?",
    ],
  ]),
  "Meet 8": week([
    [
      "Completion as Planned",
      "How much of the Week 1 plan is complete? What was dropped or changed, and why? What TRL has the project reached compared with the target?",
    ],
    [
      "Final Prototype & Results",
      "Show the final prototype. Does it meet the success criteria? What are the key results (data, graphs, test outcomes)?",
    ],
    [
      "Documentation & Report",
      "Is the final report complete (problem, method, results, conclusion)? Could someone else rebuild or continue the project from your documents?",
    ],
    [
      "Pitch Quality",
      "Pitch the project in 2 minutes: problem, solution, results, impact. Can every member answer questions confidently?",
    ],
    [
      "Next Steps & Roadmap",
      "What's next after these 8 weeks: next TRL, funding, patent, competitions or a startup? What support or resources will you need for that?",
    ],
  ]),
};

export function getCriteriaForMeetingType(meetingType: string): ScoreCriterion[] {
  return MEETING_CRITERIA_BY_TYPE[meetingType] ?? MEETING_CRITERIA_BY_TYPE["Meet 1"];
}
