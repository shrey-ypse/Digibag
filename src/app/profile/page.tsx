import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { BottomNav } from "@/components/nav/BottomNav";
import { ProfileView } from "@/components/profile/ProfileView";
import { computeLongestIstStreak, type GoalRecord } from "@/lib/domain/goals";
import type { UserProfile } from "@/lib/domain/onboarding";

export default async function ProfilePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [{ data: profile }, { data: goals }, { data: deposits }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle<UserProfile>(),
      supabase
        .from("goals")
        .select("id, status, unlocked_at")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .returns<Pick<GoalRecord, "id" | "status" | "unlocked_at">[]>(),
      supabase
        .from("deposits")
        .select("deposit_date_ist")
        .eq("user_id", user.id),
    ]);

  if (!profile?.onboarding_completed_at) {
    redirect("/onboarding");
  }

  if (!profile.first_goal_completed_at) {
    redirect("/onboarding/first-goal");
  }

  const goalsList = goals ?? [];
  const depositsList = deposits ?? [];

  const goalsCreated = goalsList.length;
  const goalsUnlocked = goalsList.filter(
    (g) =>
      Boolean(g.unlocked_at) ||
      g.status === "unlocked" ||
      g.status === "bought_0_fee" ||
      g.status === "withdrawn_cash"
  ).length;
  const depositsLogged = depositsList.length;
  const longestStreak = computeLongestIstStreak(
    depositsList.map((d: { deposit_date_ist: string }) => d.deposit_date_ist)
  );

  return (
    <div className="flex flex-1 flex-col">
      <ProfileView
        email={profile.email || user.email || ""}
        incomeRhythm={profile.income_rhythm}
        moneyLeak={profile.money_leak}
        initialParkingSpot={profile.parking_spot}
        stats={{
          goalsCreated,
          goalsUnlocked,
          depositsLogged,
          longestStreak,
        }}
      />
      <BottomNav active="profile" />
    </div>
  );
}
