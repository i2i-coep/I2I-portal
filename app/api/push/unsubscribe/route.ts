import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Removes this browser's push subscription -- called when someone turns
// notifications back off. RLS (push_subscriptions_own) already confines the
// delete to rows this user owns, so no extra ownership check is needed here.
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const endpoint = body?.endpoint;
  if (!endpoint) {
    return NextResponse.json({ error: "Missing endpoint" }, { status: 400 });
  }

  await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  return NextResponse.json({ ok: true });
}
