import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { BottomNav } from "@/components/nav/BottomNav";
import { VaultDashboard } from "@/components/vault/VaultDashboard";
import { computeIstStreak, type GoalRecord } from "@/lib/domain/goals";
import type { UserProfile } from "@/lib/domain/onboarding";

export default async function VaultPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [{ data: profile }, { data: goals }, { data: depositDates }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle<UserProfile>(),
      supabase
        .from("goals")
        .select("*")
        .eq("user_id", user.id)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .returns<GoalRecord[]>(),
      supabase
        .from("deposits")
        .select("goal_id, amount_paise, deposit_date_ist")
        .eq("user_id", user.id)
        .order("deposit_date_ist", { ascending: false })
        .limit(365),
    ]);

  if (!profile?.onboarding_completed_at) {
    redirect("/onboarding");
  }

  if (!profile.first_goal_completed_at) {
    redirect("/onboarding/first-goal");
  }

  const todayIstDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

  const activeGoalIds = new Set((goals ?? []).map((g) => g.id));
  const validDeposits = (depositDates ?? []).filter(
    (row: { goal_id: string; amount_paise: number; deposit_date_ist: string }) =>
      activeGoalIds.has(row.goal_id)
  );

  const distinctDates = validDeposits.map(
    (row: { deposit_date_ist: string }) => row.deposit_date_ist
  );
  const streakDays = computeIstStreak(distinctDates);

  const todaySavedPaiseByGoal: Record<string, number> = {};
  for (const row of validDeposits) {
    if (row.deposit_date_ist === todayIstDate) {
      todaySavedPaiseByGoal[row.goal_id] =
        (todaySavedPaiseByGoal[row.goal_id] ?? 0) + row.amount_paise;
    }
  }

  return (
    <div className="flex flex-1 flex-col">
      <VaultDashboard
        initialGoals={goals ?? []}
        initialStreakDays={streakDays}
        parkingSpot={profile.parking_spot}
        todayIstDate={todayIstDate}
        initialTodaySavedByGoal={todaySavedPaiseByGoal}
      />
      <BottomNav active="vault" />
    </div>
  );
}
