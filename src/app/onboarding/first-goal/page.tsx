import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { OnboardingProgressBar } from "@/components/onboarding/OnboardingProgressBar";
import { GoalBuilder } from "@/components/goals/GoalBuilder";
import type { UserProfile } from "@/lib/domain/onboarding";

export default async function FirstGoalOnboardingPage() {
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
      "money_leak, parking_spot, onboarding_completed_at, first_goal_completed_at"
    )
    .eq("id", user.id)
    .maybeSingle<
      Pick<
        UserProfile,
        | "money_leak"
        | "parking_spot"
        | "onboarding_completed_at"
        | "first_goal_completed_at"
      >
    >();

  if (!profile?.onboarding_completed_at) {
    redirect("/onboarding");
  }

  if (profile.first_goal_completed_at) {
    redirect("/vault");
  }

  return (
    <div className="flex flex-1 flex-col">
      <OnboardingProgressBar step={4} />

      <header className="flex items-center justify-between px-5 pt-4">
        <span className="select-none bg-transparent text-[14px] font-medium text-[#71717A]">
          DigiBag
        </span>
        <span className="select-none text-[12px] font-medium tabular-nums text-[#71717A]">
          4 of 4
        </span>
      </header>

      <GoalBuilder
        mode="onboarding"
        moneyLeak={profile.money_leak}
        parkingSpot={profile.parking_spot}
      />
    </div>
  );
}
