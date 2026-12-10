import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = ["/login", "/auth/callback"];
const ONBOARDING_CHECK_PATHS = ["/", "/login", "/onboarding", "/onboarding/first-goal"];

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(
          cookiesToSet: {
            name: string;
            value: string;
            options: CookieOptions;
          }[]
        ) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const pathname = request.nextUrl.pathname;
  const isCallback = pathname.startsWith("/auth/callback");
  const isApi = pathname.startsWith("/api/");

  if (isCallback) {
    return supabaseResponse;
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isPublicPath = PUBLIC_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  );

  if (!user) {
    if (isApi) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (pathname === "/login") {
      return supabaseResponse;
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  // Skip redundant profile DB round-trips on API calls, RSC prefetches,
  // and authenticated app-tab routes (which enforce profile guards in their Server Components).
  const isPrefetch = request.headers.get("next-router-prefetch") === "1";
  const needsOnboardingRouting = ONBOARDING_CHECK_PATHS.includes(pathname);

  if (isApi || isPrefetch || !needsOnboardingRouting) {
    return supabaseResponse;
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("onboarding_completed_at, first_goal_completed_at")
    .eq("id", user.id)
    .maybeSingle();

  const hasProfile = Boolean(profile?.onboarding_completed_at);
  const hasFirstGoal = Boolean(profile?.first_goal_completed_at);

  if (!hasProfile) {
    if (pathname === "/onboarding") {
      return supabaseResponse;
    }
    const url = request.nextUrl.clone();
    url.pathname = "/onboarding";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (!hasFirstGoal) {
    if (pathname === "/onboarding/first-goal") {
      return supabaseResponse;
    }
    const url = request.nextUrl.clone();
    url.pathname = "/onboarding/first-goal";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (
    pathname === "/" ||
    isPublicPath ||
    pathname === "/onboarding" ||
    pathname.startsWith("/onboarding/")
  ) {
    const url = request.nextUrl.clone();
    url.pathname = "/vault";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
