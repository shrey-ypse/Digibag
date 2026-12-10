import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { LoginView } from "@/components/auth/LoginView";

interface LoginPageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("onboarding_completed_at, first_goal_completed_at")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile?.onboarding_completed_at) {
      redirect("/onboarding");
    }
    if (!profile.first_goal_completed_at) {
      redirect("/onboarding/first-goal");
    }
    redirect("/vault");
  }

  const params = await searchParams;
  const initialError =
    params.error === "auth_callback_failed"
      ? "Sign-in could not be completed. Please try again."
      : null;

  return <LoginView initialError={initialError} />;
}
