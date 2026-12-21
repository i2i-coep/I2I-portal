// The exact approved/allotted amount stays hidden from the team until the
// Secretary is ready to reveal it (expected end of January) -- participants
// only ever see this status label, never the number. Callers must not
// select phase2_applications.amount_approved for participant-facing views.
export function fundingStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case "approved":
      return "Approved";
    case "partial":
      return "Partially approved";
    case "rejected":
      return "Not approved this cycle";
    default:
      return "Pending";
  }
}

export function fundingIsDecided(status: string | null | undefined): boolean {
  return status === "approved" || status === "partial";
}
