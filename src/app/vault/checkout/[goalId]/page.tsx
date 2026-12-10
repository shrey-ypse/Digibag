import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CheckoutPreview } from "@/components/vault/CheckoutPreview";
import type { GoalRecord } from "@/lib/domain/goals";

interface CheckoutPageProps {
  params: Promise<{ goalId: string }>;
}

export default async function CheckoutPage({ params }: CheckoutPageProps) {
  const { goalId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: goal } = await supabase
    .from("goals")
    .select("*")
    .eq("id", goalId)
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .maybeSingle<GoalRecord>();

  if (!goal || goal.status !== "unlocked" || goal.saved_paise < goal.target_paise) {
    redirect("/vault");
  }

  const createdMs = new Date(goal.created_at).getTime();
  const unlockedMs = goal.unlocked_at
    ? new Date(goal.unlocked_at).getTime()
    : Date.now();
  const daysTaken = Math.max(
    1,
    Math.ceil((unlockedMs - createdMs) / (1000 * 60 * 60 * 24))
  );

  return <CheckoutPreview goal={goal} daysTaken={daysTaken} />;
}
