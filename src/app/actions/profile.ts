"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { ParkingSpot } from "@/lib/domain/onboarding";

const updateParkingSchema = z.object({
  parkingSpot: z.enum(["secondary_bank", "upi_lite", "physical_cash"]),
});

export async function updateParkingSpotAction(payload: unknown): Promise<{
  error?: string;
  parkingSpot?: ParkingSpot;
}> {
  const parsed = updateParkingSchema.safeParse(payload);
  if (!parsed.success) {
    return { error: "Invalid parking spot selection." };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { error: "Session expired. Please sign in again." };
  }

  const { error } = await supabase.rpc("update_parking_spot", {
    p_parking_spot: parsed.data.parkingSpot,
  });

  if (error) {
    return { error: "Could not update parking spot. Please try again." };
  }

  revalidatePath("/profile");
  revalidatePath("/vault");

  return { parkingSpot: parsed.data.parkingSpot };
}
