"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  createGoalSchema,
  logDepositSchema,
  type GoalRecord,
} from "@/lib/domain/goals";
import type { ParkingSpot } from "@/lib/domain/onboarding";

export interface CreateGoalActionResult {
  error?: string;
}

export async function createGoalAction(
  payload: unknown
): Promise<CreateGoalActionResult> {
  const parsed = createGoalSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ??
        "Check the item name, price, and timeline.",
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

  const { error } = await supabase.rpc("create_goal", {
    p_title: parsed.data.title,
    p_product_url: parsed.data.productUrl,
    p_merchant_domain: parsed.data.merchantDomain,
    p_image_url: parsed.data.imageUrl,
    p_target_paise: parsed.data.targetInr * 100,
    p_target_days: parsed.data.targetDays,
  });

  if (error) {
    return {
      error: error.message || "Could not lock this goal. Please try again.",
    };
  }

  revalidatePath("/", "layout");
  revalidatePath("/onboarding/first-goal");
  revalidatePath("/vault");
  redirect("/vault");
}

export interface LogDepositActionResult {
  error?: string;
  goal?: GoalRecord;
  depositId?: string | null;
  depositCreated?: boolean;
  streakDays?: number;
  parkingSpot?: ParkingSpot;
}

export async function logDepositAction(
  payload: unknown
): Promise<LogDepositActionResult> {
  const parsed = logDepositSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid deposit amount.",
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: "Session expired. Please sign in again." };
  }

  const { data, error } = await supabase.rpc("log_goal_deposit", {
    p_goal_id: parsed.data.goalId,
    p_amount_paise: parsed.data.amountInr * 100,
    p_idempotency_key: parsed.data.idempotencyKey,
  });

  if (error || !data) {
    return {
      error: error?.message ?? "Could not log this deposit. Please try again.",
    };
  }

  const result = data as {
    goal: GoalRecord;
    deposit_id: string | null;
    deposit_created: boolean;
    streak_days: number;
    parking_spot: ParkingSpot;
  };

  revalidatePath("/vault");

  return {
    goal: result.goal,
    depositId: result.deposit_id,
    depositCreated: result.deposit_created,
    streakDays: result.streak_days,
    parkingSpot: result.parking_spot,
  };
}

const checkoutSchema = z.object({
  goalId: z.string().uuid("Invalid goal."),
  intentType: z.enum(["affiliate_checkout", "cash_withdraw"]),
});

export interface CompleteCheckoutActionResult {
  error?: string;
  goal?: GoalRecord;
  intentType?: "affiliate_checkout" | "cash_withdraw";
}

export async function completeGoalCheckoutAction(
  payload: unknown
): Promise<CompleteCheckoutActionResult> {
  const parsed = checkoutSchema.safeParse(payload);
  if (!parsed.success) {
    return { error: "Invalid checkout choice." };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: "Session expired. Please sign in again." };
  }

  const { data, error } = await supabase.rpc("complete_goal_checkout", {
    p_goal_id: parsed.data.goalId,
    p_intent_type: parsed.data.intentType,
  });

  if (error || !data) {
    return {
      error:
        error?.message ?? "Could not record checkout choice. Please try again.",
    };
  }

  const result = data as { goal: GoalRecord };

  revalidatePath("/vault");
  revalidatePath("/profile");

  return {
    goal: result.goal,
    intentType: parsed.data.intentType,
  };
}

const goalIdSchema = z.string().uuid("Invalid goal.");
const depositIdSchema = z.string().uuid("Invalid deposit.");

export interface DeleteGoalActionResult {
  error?: string;
  deleted?: boolean;
  goalId?: string;
}

export async function deleteGoalAction(
  goalId: string
): Promise<DeleteGoalActionResult> {
  const parsed = goalIdSchema.safeParse(goalId);
  if (!parsed.success) {
    return { error: "Invalid goal." };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: "Session expired. Please sign in again." };
  }

  const { error } = await supabase.rpc("delete_active_goal", {
    p_goal_id: parsed.data,
  });

  if (error) {
    return {
      error: error.message || "Could not delete this goal. Please try again.",
    };
  }

  revalidatePath("/vault");
  revalidatePath("/profile");

  return { deleted: true, goalId: parsed.data };
}

export interface UndoDepositActionResult {
  error?: string;
  goal?: GoalRecord;
  streakDays?: number;
  undoneAmountPaise?: number;
}

export async function undoDepositAction(
  depositId: string
): Promise<UndoDepositActionResult> {
  const parsed = depositIdSchema.safeParse(depositId);
  if (!parsed.success) {
    return { error: "Invalid deposit." };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: "Session expired. Please sign in again." };
  }

  const { data, error } = await supabase.rpc("undo_goal_deposit", {
    p_deposit_id: parsed.data,
  });

  if (error || !data) {
    return {
      error: error?.message ?? "Could not undo this deposit.",
    };
  }

  const result = data as {
    goal: GoalRecord;
    streak_days: number;
    undone_amount_paise: number;
  };

  revalidatePath("/vault");
  revalidatePath("/profile");

  return {
    goal: result.goal,
    streakDays: result.streak_days,
    undoneAmountPaise: result.undone_amount_paise,
  };
}
