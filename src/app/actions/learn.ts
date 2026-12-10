"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const toggleSchema = z.object({
  cardSlug: z.enum([
    "cibil_wreck",
    "apr_math",
    "upi_drain",
    "digital_gold_gst",
    "ten_day_rule",
  ]),
});

export async function toggleLearnCardAction(payload: unknown): Promise<{
  error?: string;
  acknowledged?: boolean;
}> {
  const parsed = toggleSchema.safeParse(payload);
  if (!parsed.success) {
    return { error: "Invalid card." };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: "Session expired." };
  }

  const { data, error } = await supabase.rpc("toggle_learn_card", {
    p_card_slug: parsed.data.cardSlug,
  });

  if (error || !data) {
    return { error: "Could not save progress." };
  }

  revalidatePath("/learn");

  const result = data as { acknowledged: boolean };
  return { acknowledged: result.acknowledged };
}
