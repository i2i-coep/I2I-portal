import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Saves (or re-saves) the browser's push subscription for the logged-in
// user. Called from lib/push/subscribe.ts right after
// pushManager.subscribe() succeeds -- the subscription object itself is
// per-browser/device, so a person who enables notifications on both their
// laptop and phone ends up with two rows here, both targeted on send.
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
  const p256dh = body?.keys?.p256dh;
  const auth = body?.keys?.auth;
  if (!endpoint || !p256dh || !auth) {
    return NextResponse.json({ error: "Invalid subscription" }, { status: 400 });
  }

  const { error } = await supabase
    .from("push_subscriptions")
    .upsert(
      { user_auth_id: user.id, endpoint, p256dh, auth },
      { onConflict: "endpoint" }
    );

  if (error) {
    console.error("Failed to save push subscription:", error);
    return NextResponse.json({ error: "Could not save subscription" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
