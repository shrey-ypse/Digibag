import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const ALLOWED_EVENTS = [
  "app_session_started",
  "tab_viewed",
  "link_fetch_attempted",
  "starter_chip_selected",
  "goal_deleted",
  "deposit_undone",
  "withdraw_sheet_opened",
  "withdraw_kept_goal",
  "learn_card_expanded",
  "reminder_action",
  "install_prompt_action",
] as const;

const eventSchema = z.object({
  eventName: z.enum(ALLOWED_EVENTS),
  metadata: z
    .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
    .optional()
    .default({}),
});

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = eventSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid event" }, { status: 400 });
    }

    const metaJson = JSON.stringify(parsed.data.metadata);
    if (metaJson.length > 512) {
      return NextResponse.json({ error: "Metadata too large" }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ ok: true }, { status: 200 });
    }

    await supabase.rpc("log_user_event", {
      p_event_name: parsed.data.eventName,
      p_metadata: parsed.data.metadata,
    });

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch {
    return NextResponse.json({ ok: true }, { status: 200 });
  }
}
