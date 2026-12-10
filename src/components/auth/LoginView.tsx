"use client";

import { useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

interface LoginViewProps {
  initialError?: string | null;
}

export function LoginView({ initialError }: LoginViewProps) {
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    initialError ?? null
  );
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  async function handleGoogleSignIn() {
    setErrorMessage(null);
    setInfoMessage(null);
    setLoadingGoogle(true);

    try {
      const supabase = createClient();
      const redirectTo = `${window.location.origin}/auth/callback`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
        },
      });

      if (error) {
        setErrorMessage(error.message);
        setLoadingGoogle(false);
      }
    } catch {
      setErrorMessage("Unable to start Google sign-in. Please try again.");
      setLoadingGoogle(false);
    }
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || password.length < 6) {
      setErrorMessage("Enter a valid email and a password of at least 6 characters.");
      return;
    }

    setLoadingEmail(true);
    try {
      const supabase = createClient();

      if (authMode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });

        if (error) {
          setErrorMessage(error.message);
          setLoadingEmail(false);
          return;
        }

        window.location.assign("/");
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (error) {
        setErrorMessage(error.message);
        setLoadingEmail(false);
        return;
      }

      if (data.session) {
        window.location.assign("/");
        return;
      }

      setInfoMessage(
        "Check your email to confirm your beta account, then sign in here."
      );
      setAuthMode("signin");
      setLoadingEmail(false);
    } catch {
      setErrorMessage("Something went wrong. Please try again.");
      setLoadingEmail(false);
    }
  }

  const isBusy = loadingGoogle || loadingEmail;

  return (
    <main className="flex flex-1 flex-col justify-between px-5 pb-8 safe-top safe-bottom">
      {/* Top Zone */}
      <header className="flex items-center justify-between pt-3">
        <div className="flex select-none items-center gap-2">
          <span className="bg-transparent text-[16px] font-semibold tracking-tight text-[#FAFAFA]">
            DigiBag
          </span>
          <span className="rounded-full border border-white/[0.08] bg-[#121215] px-2 py-0.5 text-[11px] font-medium text-[#71717A]">
            Beta
          </span>
        </div>
        <span className="select-none text-[12px] font-medium tabular-nums text-[#71717A]">
          1 of 4
        </span>
      </header>

      {/* Middle Zone */}
      <section className="my-auto py-10">
        <h1 className="text-[28px] font-semibold leading-[1.2] tracking-[-0.025em] text-[#FAFAFA]">
          Keep your money out of UPI impulse traps.
        </h1>
        <p className="mt-4 text-[15px] leading-relaxed text-[#A1A1AA]">
          Save ₹50 a day for what you actually want. Zero debt. Zero gold GST.
        </p>
      </section>

      {/* Bottom Action Zone */}
      <section className="space-y-3">
        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-[#EF4444]/30 bg-[#EF4444]/10 px-4 py-3 text-[13px] text-[#FAFAFA]"
          >
            {errorMessage}
          </div>
        )}

        {infoMessage && (
          <div className="rounded-xl border border-[#10B981]/30 bg-[#10B981]/10 px-4 py-3 text-[13px] text-[#FAFAFA]">
            {infoMessage}
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={isBusy}
          className="flex h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-[#FAFAFA] px-4 text-[15px] font-semibold text-[#09090B] transition-transform duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loadingGoogle ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <svg
              aria-hidden="true"
              className="h-4 w-4"
              viewBox="0 0 24 24"
            >
              <path
                fill="#09090B"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
              />
            </svg>
          )}
          <span>Continue with Google</span>
        </button>

        {!showEmailForm ? (
          <button
            type="button"
            onClick={() => {
              setShowEmailForm(true);
              setErrorMessage(null);
            }}
            disabled={isBusy}
            className="flex h-12 w-full items-center justify-center rounded-xl border border-white/[0.08] bg-[#121215] px-4 text-[15px] font-medium text-[#FAFAFA] transition-transform duration-150 hover:bg-[#18181B] active:scale-[0.98] disabled:opacity-60"
          >
            Continue with Email
          </button>
        ) : (
          <form
            onSubmit={handleEmailSubmit}
            className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#121215] p-4"
          >
            <div className="flex rounded-[10px] border border-white/[0.08] bg-[#09090B] p-1">
              <button
                type="button"
                onClick={() => {
                  setAuthMode("signin");
                  setErrorMessage(null);
                }}
                className={`flex-1 rounded-[7px] py-1.5 text-[13px] font-medium transition-colors ${
                  authMode === "signin"
                    ? "bg-[#18181B] text-[#FAFAFA]"
                    : "text-[#71717A]"
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode("signup");
                  setErrorMessage(null);
                }}
                className={`flex-1 rounded-[7px] py-1.5 text-[13px] font-medium transition-colors ${
                  authMode === "signup"
                    ? "bg-[#18181B] text-[#FAFAFA]"
                    : "text-[#71717A]"
                }`}
              >
                Create account
              </button>
            </div>

            <div className="space-y-2.5">
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@college.edu"
                className="h-11 w-full rounded-[10px] border border-white/[0.08] bg-[#18181B] px-3.5 text-[16px] text-[#FAFAFA] placeholder:text-[#71717A] focus:border-white/25 focus:outline-none"
              />

              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete={
                    authMode === "signin" ? "current-password" : "new-password"
                  }
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password (min. 6 characters)"
                  className="h-11 w-full rounded-[10px] border border-white/[0.08] bg-[#18181B] pl-3.5 pr-11 text-[16px] text-[#FAFAFA] placeholder:text-[#71717A] focus:border-white/25 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-[#71717A] hover:text-[#FAFAFA]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isBusy}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/[0.08] bg-[#18181B] text-[14px] font-semibold text-[#FAFAFA] transition-transform duration-150 hover:bg-white/[0.1] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loadingEmail && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>
                {authMode === "signin"
                  ? "Sign in with Email"
                  : "Create Beta Account"}
              </span>
            </button>
          </form>
        )}

        <p className="pt-2 text-center text-[12px] text-[#71717A]">
          Closed Beta · Version 1 never connects to your bank account.
        </p>
      </section>
    </main>
  );
}
