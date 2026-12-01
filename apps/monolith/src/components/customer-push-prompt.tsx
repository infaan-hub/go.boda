"use client";

import * as React from "react";
import { BellRing, X } from "lucide-react";

type PushPromptState =
  | "loading"
  | "unsupported"
  | "unconfigured"
  | "prompt"
  | "denied"
  | "subscribed"
  | "error";

function decodeVapidKey(value: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

export function CustomerPushPrompt({ locale }: { locale: "sw" | "en" }) {
  const sw = locale === "sw";
  const [state, setState] = React.useState<PushPromptState>("loading");
  const [busy, setBusy] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const saveSubscription = React.useCallback(
    async (subscription: PushSubscription) => {
      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error("Push subscription is missing keys.");
      }
      const res = await fetch("/api/customer/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
          userAgent: navigator.userAgent.slice(0, 300),
        }),
      });
      if (!res.ok) {
        throw new Error("Could not save the push subscription.");
      }
    },
    []
  );

  React.useEffect(() => {
    let cancelled = false;

    async function initialize() {
      if (
        typeof window === "undefined" ||
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window)
      ) {
        setState("unsupported");
        return;
      }

      const res = await fetch("/api/customer/push/subscribe", {
        cache: "no-store",
      });
      if (res.status === 401) {
        // Signed-out visitors should never see the prompt.
        setState("unconfigured");
        return;
      }
      if (!res.ok) {
        setState("error");
        return;
      }

      const config = (await res.json()) as {
        configured?: boolean;
        vapidPublicKey?: string | null;
      };
      if (!config.configured || !config.vapidPublicKey) {
        setState("unconfigured");
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();

      if (!subscription && Notification.permission === "granted") {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeVapidKey(config.vapidPublicKey),
        });
      }

      if (subscription) {
        await saveSubscription(subscription);
      }

      if (cancelled) return;
      if (Notification.permission === "denied") {
        setState("denied");
      } else if (subscription) {
        setState("subscribed");
      } else {
        setState("prompt");
      }
    }

    initialize().catch(() => {
      if (!cancelled) setState("error");
    });

    return () => {
      cancelled = true;
    };
  }, [saveSubscription]);

  const enablePush = React.useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState("denied");
        return;
      }

      const configRes = await fetch("/api/customer/push/subscribe", {
        cache: "no-store",
      });
      const config = (await configRes.json().catch(() => null)) as {
        vapidPublicKey?: string | null;
      } | null;
      if (!config?.vapidPublicKey) {
        throw new Error("Push is not configured.");
      }

      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeVapidKey(config.vapidPublicKey),
        });
      }

      await saveSubscription(subscription);
      setState("subscribed");
      window.setTimeout(() => setDismissed(true), 2500);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : sw
            ? "Imeshindikana kuwezesha taarifa."
            : "Could not enable notifications."
      );
    } finally {
      setBusy(false);
    }
  }, [saveSubscription, sw]);

  if (
    state === "loading" ||
    state === "unsupported" ||
    state === "unconfigured" ||
    state === "subscribed" ||
    dismissed
  ) {
    return null;
  }

  return (
    <div className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-md rounded-2xl border border-[#17645F]/20 bg-[#FAF7F2] p-4 shadow-2xl">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#17645F]/10 text-[#17645F]">
          <BellRing className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-[#17645F]">
            {state === "denied"
              ? sw
                ? "Taarifa za safari zimezuiwa"
                : "Ride notifications are blocked"
              : sw
                ? "Pata taarifa za safari yako"
                : "Get live ride notifications"}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#122927]/70">
            {state === "denied"
              ? sw
                ? "Ruhusu taarifa kwenye mipangilio ya kivinjari chako kisha ujaribu tena."
                : "Allow notifications in your browser settings, then try again."
              : sw
                ? "Tumia taarifa za papo hapo kuhusu dereva, kuwasili, kuanza na kukamilika kwa safari."
                : "Enable instant updates when your driver accepts, arrives, starts and completes your trip."}
          </p>
          {error && (
            <p className="mt-2 text-xs font-medium text-[#A93232]">{error}</p>
          )}
          {state !== "denied" && (
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={() => void enablePush()}
                disabled={busy}
                className="inline-flex items-center justify-center rounded-full bg-[#17645F] px-4 py-2 text-xs font-bold uppercase tracking-[0.08em] text-[#F3EEE8] transition hover:bg-[#114E4A] disabled:opacity-60"
              >
                {busy
                  ? sw
                    ? "Inawezesha..."
                    : "Enabling..."
                  : sw
                    ? "Wezesha"
                    : "Enable"}
              </button>
              <button
                type="button"
                onClick={() => setDismissed(true)}
                className="inline-flex items-center justify-center rounded-full border border-[#17645F]/25 px-4 py-2 text-xs font-bold text-[#17645F] transition hover:bg-[#17645F]/10"
              >
                {sw ? "Baadaye" : "Later"}
              </button>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss notifications prompt"
          className="rounded-full p-1 text-[#122927]/45 transition hover:bg-[#17645F]/10 hover:text-[#17645F]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
