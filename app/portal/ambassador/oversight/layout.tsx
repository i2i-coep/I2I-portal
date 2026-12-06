import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Chief Ambassador-only section of the shared Ambassador portal — Ambassador
// and Head land back on the portal's root if they ever hit this URL
// directly (the sidebar never links them here in the first place).
export default async function OversightLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: staff } = await supabase.from("staff_profiles").select("role").eq("id", user.id).maybeSingle();
  if (staff?.role !== "chief_ambassador") redirect("/portal/ambassador");

  return <>{children}</>;
}
