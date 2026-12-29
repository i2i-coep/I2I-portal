"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AuthCard } from "@/components/auth-card";
import { Field, TextInput } from "@/components/form-fields";

export default function SetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);

  useEffect(() => {
    // The invite link puts the session tokens in the URL hash fragment
    // (#access_token=...&refresh_token=...) rather than a query string —
    // @supabase/ssr's browser client doesn't auto-consume that on its own,
    // so without this, updateUser() below fails with "Auth session missing!"
    // Awaited (and the submit button disabled until it resolves) so a fast
    // submit can never race ahead of the session actually being set.
    // Invite tokens are single-use and expire — if setSession itself fails
    // (link already used, e.g. by an email client's own link-safety
    // pre-fetch, or just expired), surface that now rather than letting
    // updateUser() fail mysteriously later with the password looking like
    // it saved when it didn't.
    const params = new URLSearchParams(window.location.hash.slice(1));
    const access_token = params.get("access_token");
    const refresh_token = params.get("refresh_token");
    if (access_token && refresh_token) {
      createClient()
        .auth.setSession({ access_token, refresh_token })
        .then(({ error: sessionErr }) => {
          if (sessionErr) {
            setError("This invite link is invalid, expired, or already used. Ask the Secretary to resend it.");
          }
          setSessionReady(true);
        });
    } else {
      setSessionReady(true);
    }
  }, []);

  async function submit() {
    setError(null);
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    const supabase = createClient();
    const { error: updateErr } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (updateErr) {
      setError(updateErr.message);
      return;
    }
    router.push("/dashboard");
  }

  return (
    <AuthCard
      title="Set your password"
      subtitle="This will be your login for the I2I portal."
    >
      <div className="space-y-4">
        <Field label="New password" required>
          <TextInput
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
          />
        </Field>
        <Field label="Confirm password" required>
          <TextInput
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </Field>
        {error && (
          <p className="rounded-lg bg-red-500/10 border border-red-500/20 px-3 py-2 text-sm text-red-400">{error}</p>
        )}
        <button
          onClick={submit}
          disabled={loading || !sessionReady}
          className="w-full rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-paper transition hover:bg-ink-light disabled:opacity-60"
        >
          {!sessionReady ? "Verifying link..." : loading ? "Saving..." : "Save password and continue"}
        </button>
      </div>
    </AuthCard>
  );
}
