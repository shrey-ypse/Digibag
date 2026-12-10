"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { onboardingSchema } from "@/lib/domain/onboarding";

export interface OnboardingActionResult {
  error?: string;
}

export async function completeOnboardingAction(
  payload: unknown
): Promise<OnboardingActionResult> {
  const parsed = onboardingSchema.safeParse(payload);

  if (!parsed.success) {
    return {
      error: "Please answer all four questions before continuing.",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login");
  }

  const { error } = await supabase.rpc("complete_onboarding_profile", {
    p_income_rhythm: parsed.data.incomeRhythm,
    p_loan_exposure: parsed.data.loanExposure,
    p_money_leak: parsed.data.moneyLeak,
    p_parking_spot: parsed.data.parkingSpot,
  });

  if (error) {
    return {
      error: "Could not save your preferences. Please try again.",
    };
  }

  revalidatePath("/", "layout");
  revalidatePath("/onboarding/first-goal");
  revalidatePath("/vault");
  redirect("/onboarding/first-goal");
}
