import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { extractUrlAndShareTitle } from "@/lib/domain/goals";
import { safeFetchProductMetadata } from "@/lib/security/safe-fetch";

const requestSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1, "Paste a product link first.")
    .max(2048, "Link is too long."),
});

// Simple per-user sliding window rate limiter (15 fetches / 60s)
const userFetchTimestamps = new Map<string, number[]>();
const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 15;

function isRateLimited(userId: string): boolean {
  const now = Date.now();
  const recent = (userFetchTimestamps.get(userId) ?? []).filter(
    (ts) => now - ts < WINDOW_MS
  );
  if (recent.length >= MAX_REQUESTS_PER_WINDOW) {
    userFetchTimestamps.set(userId, recent);
    return true;
  }
  recent.push(now);
  userFetchTimestamps.set(userId, recent);
  return false;
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (isRateLimited(user.id)) {
    return NextResponse.json(
      { error: "Too many link checks. Wait a few seconds and try again." },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Enter a valid product URL." },
      { status: 400 }
    );
  }

  const { url: extractedUrl } = extractUrlAndShareTitle(parsed.data.url);
  if (!extractedUrl) {
    return NextResponse.json(
      { error: "Enter a valid http:// or https:// link." },
      { status: 400 }
    );
  }

  const metadata = await safeFetchProductMetadata(extractedUrl);

  // Non-blocking server-side event log
  const tierOrStatus = metadata.status === "fallback" ? "fallback" : "direct";

  void supabase
    .rpc("log_user_event", {
      p_event_name: "link_fetch_attempted",
      p_metadata: {
        domain: metadata.merchantDomain,
        tier_or_status: tierOrStatus,
      },
    })
    .then(undefined, () => {});

  return NextResponse.json(metadata, { status: 200 });
}
