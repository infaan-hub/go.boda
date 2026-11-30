"use client";

import * as React from "react";
import { useLocale } from "next-intl";
import { CustomerHomeView } from "@/components/customer-home-view";

export default function HomePage() {
  const locale = useLocale() === "sw" ? "sw" : "en";

  React.useEffect(() => {
    const clientId =
      process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ??
      "953319135012-fhspgcdjvir6pqdv7e8rhivjsnt2fp3p.apps.googleusercontent.com";
    const redirectUri = `${window.location.origin}/api/customer/auth/google/callback`;
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      prompt: "select_account",
    });
    const timer = window.setTimeout(() => {
      window.location.href = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
    }, 10000);
    return () => window.clearTimeout(timer);
  }, []);

  return <CustomerHomeView locale={locale} customerName="Guest" />;
}
