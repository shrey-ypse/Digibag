import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { OnboardingFlow } from "@/components/onboarding/OnboardingFlow";
import type { UserProfile } from "@/lib/domain/onboarding";

export default async function OnboardingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select(
      "income_rhythm, loan_exposure, money_leak, parking_spot, onboarding_completed_at, first_goal_completed_at"
    )
    .eq("id", user.id)
    .maybeSingle<
      Pick<
        UserProfile,
        | "income_rhythm"
        | "loan_exposure"
        | "money_leak"
        | "parking_spot"
        | "onboarding_completed_at"
        | "first_goal_completed_at"
      >
    >();

  if (profile?.onboarding_completed_at) {
    if (!profile.first_goal_completed_at) {
      redirect("/onboarding/first-goal");
    }
    redirect("/vault");
  }

  return (
    <OnboardingFlow
      initialIncomeRhythm={profile?.income_rhythm ?? null}
      initialLoanExposure={profile?.loan_exposure ?? null}
      initialMoneyLeak={profile?.money_leak ?? null}
      initialParkingSpot={profile?.parking_spot ?? null}
    />
  );
}
