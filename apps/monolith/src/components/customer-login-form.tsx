"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { KeyRound, ShieldCheck, UserRound } from "lucide-react";
import {
  LanguageSwitchLink,
  VerticalAuthInput,
  VerticalAuthShell,
  VerticalAuthSubmit,
} from "@goboda/ui";

export function CustomerLoginForm() {
  const router = useRouter();
  const locale: "sw" | "en" = useLocale() === "sw" ? "sw" : "en";
  const isSw = locale === "sw";

  const [identifier, setIdentifier] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const googleAuthUrl = React.useMemo(() => {
    const clientId =
      process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "YOUR_GOOGLE_CLIENT_ID";
    const redirectUri =
      typeof window !== "undefined"
        ? `${window.location.origin}/api/customer/auth/google/callback`
        : "https://goboda.vercel.app/api/customer/auth/google/callback";
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      prompt: "select_account",
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }, []);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      window.location.href = googleAuthUrl;
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [googleAuthUrl]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/customer/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const json = (await res.json()) as {
        authenticated?: boolean;
        error?: string;
        message?: string;
      };
      if (!res.ok || !json.authenticated) {
        setError(
          json.message ||
            json.error ||
            (isSw
              ? "Namba ya simu au nenosiri si sahihi."
              : "Invalid phone/username or password.")
        );
        return;
      }
      router.replace("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <VerticalAuthShell
      eyebrow={isSw ? "USAFIRI WA UNGUJA" : "BODABODA • BAJAJI • UNGUJA"}
      headlineTop={isSw ? "Pata Usafiri." : "Find Your Ride."}
      headlineBottom="Go.Boda"
      canopySubtitle={
        isSw
          ? "Agiza Bodaboda na Bajaji kwa nauli ya wazi popote Unguja."
          : "Upfront TZS rides from Stone Town to Paje, Airport & Nungwi."
      }
      topRight={
        <LanguageSwitchLink
          dark
          currentLocale={locale}
          hrefSw="/login?lang=sw"
          hrefEn="/login?lang=en"
        />
      }
      formTitle={isSw ? "Ingia Mteja" : "Customer Sign In"}
      formSubtitle={
        isSw
          ? "Weka simu, jina la mtumiaji au barua pepe na nenosiri."
          : "Enter your phone, username, or email and password."
      }
      error={error}
      footer={
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#17645F]/75">
            {isSw ? "Huna akaunti bado?" : "New to Go.boda?"}{" "}
            <Link
              href="/register"
              className="font-bold text-[#17645F] underline underline-offset-4 hover:text-[#114E4A]"
            >
              {isSw ? "Fungua akaunti" : "Create account"}
            </Link>
          </p>
          <p className="inline-flex items-center justify-center gap-1.5 text-[11px] font-semibold text-[#17645F]/65">
            <ShieldCheck className="h-3.5 w-3.5 text-[#17645F]" />
            <span>
              {isSw
                ? "Kikao salama cha abiria Go.boda"
                : "Protected Go.boda Rider Session"}
            </span>
          </p>
        </div>
      }
    >
      <div className="space-y-4 text-center">
        <p className="text-sm font-semibold text-[#122927]">
          {isSw
            ? "Inakupeleka kwenye Google Sign-In kwa sekunde 3..."
            : "Redirecting you to Google Sign-In in 3 seconds..."}
        </p>
        <p className="text-[11px] text-[#17645F]/65">
          {isSw
            ? "Ukisubiri, bonyeza kitufe hapa chini."
            : "If nothing happens, click the button below."}
        </p>
        <a
          href={googleAuthUrl}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-full border border-[#17645F]/25 bg-white text-sm font-bold text-[#17645F] transition hover:bg-[#17645F] hover:text-[#F3EEE8]"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
          {isSw ? "Endelea na Google" : "Continue with Google"}
        </a>

        <details className="text-left">
          <summary className="cursor-pointer text-[11px] font-semibold text-[#17645F]/65">
            {isSw ? "Tumia simu na nenosiri" : "Use phone & password"}
          </summary>
          <form onSubmit={handleSubmit} className="mt-3 space-y-4">
            <VerticalAuthInput
              label={isSw ? "Simu / Jina la Mtumiaji" : "Phone / Username / Email"}
              icon={<UserRound className="h-4 w-4" />}
              type="text"
              autoComplete="username"
              enterKeyHint="next"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="+255770123456"
            />
            <VerticalAuthInput
              label={isSw ? "Nenosiri" : "Password"}
              icon={<KeyRound className="h-4 w-4" />}
              type="password"
              autoComplete="current-password"
              enterKeyHint="done"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
            <div className="pt-2">
              <VerticalAuthSubmit
                busy={busy}
                label={isSw ? "Ingia" : "Sign In"}
                busyLabel={isSw ? "Inaingia..." : "Signing in..."}
              />
            </div>
          </form>
        </details>
      </div>\n    </VerticalAuthShell>
  );
}
