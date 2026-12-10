import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { GoalBuilder } from "@/components/goals/GoalBuilder";
import { BottomNav } from "@/components/nav/BottomNav";
import type { UserProfile } from "@/lib/domain/onboarding";

export default async function AddGoalPage() {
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

  if (!profile.first_goal_completed_at) {
    redirect("/onboarding/first-goal");
  }

  return (
    <div className="flex flex-1 flex-col">
      <GoalBuilder
        mode="add"
        moneyLeak={profile.money_leak}
        parkingSpot={profile.parking_spot}
      />
      <BottomNav active="add" />
    </div>
  );
}
