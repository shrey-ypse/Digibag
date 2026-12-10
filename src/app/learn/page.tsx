import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { BottomNav } from "@/components/nav/BottomNav";
import { LearnCardsList } from "@/components/learn/LearnCardsList";
import {
  getOrderedLearnCards,
  type LearnCardSlug,
} from "@/lib/domain/learn";
import type { UserProfile } from "@/lib/domain/onboarding";

export default async function LearnPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [{ data: profile }, { data: progressRows }] = await Promise.all([
    supabase
      .from("profiles")
      .select("loan_exposure, onboarding_completed_at, first_goal_completed_at")
      .eq("id", user.id)
      .maybeSingle<
        Pick<
          UserProfile,
          "loan_exposure" | "onboarding_completed_at" | "first_goal_completed_at"
        >
      >(),
    supabase
      .from("learn_progress")
      .select("card_slug")
      .eq("user_id", user.id),
  ]);

  if (!profile?.onboarding_completed_at) {
    redirect("/onboarding");
  }

  if (!profile.first_goal_completed_at) {
    redirect("/onboarding/first-goal");
  }

  const orderedCards = getOrderedLearnCards(profile.loan_exposure);
  const acknowledgedSlugs = (progressRows ?? []).map(
    (row: { card_slug: string }) => row.card_slug as LearnCardSlug
  );

  return (
    <div className="flex flex-1 flex-col">
      <main className="flex flex-1 flex-col px-5 pb-28 pt-[calc(1.75rem+env(safe-area-inset-top))]">
        <header className="mb-6">
          <h1 className="text-[24px] font-semibold tracking-tight text-[#FAFAFA]">
            Money Reality
          </h1>
          <p className="mt-1 text-[14px] text-[#A1A1AA]">
            30-second reads. Real Indian rupee math, zero gyaan.
          </p>
        </header>

        <LearnCardsList
          cards={orderedCards}
          initialAcknowledgedSlugs={acknowledgedSlugs}
        />
      </main>
      <BottomNav active="learn" />
    </div>
  );
}
