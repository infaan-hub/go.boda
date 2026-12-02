"use client";

import * as React from "react";
import { Bike, CarFront, CheckCircle2 } from "lucide-react";
import { TransportType } from "@goboda/shared-types";
import { RiderDriverPortalShell } from "./rider-driver-portal-shell";

export type RiderDriverTripStage = 1 | 2 | 3 | 4;

const STAGE_LABELS: Record<
  RiderDriverTripStage,
  { sw: string; en: string }
> = {
  1: { sw: "Thibitisha", en: "Confirm" },
  2: { sw: "Pakia", en: "Pickup" },
  3: { sw: "Mwisho", en: "Destination" },
  4: { sw: "Imekamilika", en: "Finalized" },
};

export function RiderDriverTripStageShell({
  locale,
  transportType,
  stage,
  title,
  subtitle,
  children,
}: {
  locale: "sw" | "en";
  transportType: TransportType;
  stage: RiderDriverTripStage;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const [nightMode, setNightMode] = React.useState(false);
  const isBodaboda = transportType === TransportType.BODABODA;
  const categoryLabel = isBodaboda
    ? locale === "sw"
      ? "Rider wa Bodaboda"
      : "Bodaboda Rider"
    : locale === "sw"
      ? "Dereva wa Bajaji"
      : "Bajaji Driver";

  const mutedTone = nightMode ? "text-[#F3EEE8]/70" : "text-[#17645F]/70";

  return (
    <RiderDriverPortalShell
      locale={locale}
      categoryLabel={categoryLabel}
      nightMode={nightMode}
      onToggleNightMode={() => setNightMode((value) => !value)}
      showSignOut
    >
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:px-6">
        <header className="space-y-3 border-b border-[#17645F]/15 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p
                className={`text-[10px] font-bold uppercase tracking-[0.24em] ${mutedTone}`}
              >
                {categoryLabel}
              </p>
              <h1 className="mt-1 font-display text-3xl uppercase leading-none text-[#17645F] sm:text-4xl">
                {title}
              </h1>
            </div>
            <span
              className={`inline-flex h-11 w-11 items-center justify-center rounded-full border ${
                nightMode
                  ? "border-[#F3EEE8]/20 bg-[#0D302E] text-[#F3EEE8]"
                  : "border-[#17645F]/20 bg-[#F3EEE8] text-[#17645F]"
              }`}
            >
              {isBodaboda ? (
                <Bike className="h-5 w-5" />
              ) : (
                <CarFront className="h-5 w-5" />
              )}
            </span>
          </div>
          {subtitle ? (
            <p className={`max-w-2xl text-sm ${mutedTone}`}>{subtitle}</p>
          ) : null}

          <ol className="flex items-center gap-1.5 pt-1">
            {([1, 2, 3, 4] as RiderDriverTripStage[]).map((step) => {
              const complete = step < stage;
              const current = step === stage;
              return (
                <li key={step} className="flex min-w-0 flex-1 items-center gap-1.5">
                  <span
                    className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[10px] font-extrabold ${
                      complete
                        ? "border-[#17645F] bg-[#17645F] text-[#F3EEE8]"
                        : current
                          ? "border-[#B86B2B] bg-[#B86B2B] text-[#FAF7F2]"
                          : nightMode
                            ? "border-[#F3EEE8]/20 text-[#F3EEE8]/60"
                            : "border-[#17645F]/20 text-[#17645F]/50"
                    }`}
                  >
                    {complete ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      step
                    )}
                  </span>
                  <span
                    className={`truncate text-[10px] font-bold uppercase tracking-[0.08em] ${
                      current || complete ? "" : mutedTone
                    }`}
                  >
                    {locale === "sw"
                      ? STAGE_LABELS[step].sw
                      : STAGE_LABELS[step].en}
                  </span>
                  {step < 4 ? (
                    <span
                      className={`h-px min-w-2 flex-1 ${
                        complete
                          ? "bg-[#17645F]"
                          : nightMode
                            ? "bg-[#F3EEE8]/15"
                            : "bg-[#17645F]/15"
                      }`}
                    />
                  ) : null}
                </li>
              );
            })}
          </ol>
        </header>

        <div className="space-y-4">{children}</div>
      </main>
    </RiderDriverPortalShell>
  );
}
