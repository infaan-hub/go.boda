import Link from "next/link";
import { ArrowRight, Route } from "lucide-react";
import { TransportType } from "@goboda/shared-types";
import { RiderDriverTripStageShell } from "./rider-driver-trip-stage-shell";

export function RiderDriverTripEmptyState({
  locale,
  transportType,
  title,
  message,
}: {
  locale: "sw" | "en";
  transportType: TransportType;
  title: string;
  message: string;
}) {
  return (
    <RiderDriverTripStageShell
      locale={locale}
      transportType={transportType}
      stage={1}
      title={title}
    >
      <section className="rounded-3xl border border-dashed border-[#17645F]/25 bg-white p-8 text-center shadow-sm">
        <Route className="mx-auto h-10 w-10 text-[#17645F]/50" />
        <p className="mt-3 font-display text-2xl uppercase text-[#17645F]">
          {locale === "sw" ? "HAKUNA SAFARI INAYOENDELEA" : "NO ACTIVE TRIP"}
        </p>
        <p className="mx-auto mt-2 max-w-md text-sm text-[#122927]/65">
          {message}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Link
            href={`/rider-driver/trips?lang=${locale}`}
            className="inline-flex h-11 items-center gap-2 rounded-full bg-[#17645F] px-5 text-sm font-bold text-[#F3EEE8] transition hover:bg-[#114E4A]"
          >
            {locale === "sw" ? "Tafuta safari" : "Find a trip"}
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href={`/rider-driver/trips/history?lang=${locale}`}
            className="inline-flex h-11 items-center gap-2 rounded-full border border-[#17645F]/25 px-5 text-sm font-bold text-[#17645F] transition hover:bg-[#17645F] hover:text-[#F3EEE8]"
          >
            {locale === "sw" ? "Historia" : "Trip history"}
          </Link>
        </div>
      </section>
    </RiderDriverTripStageShell>
  );
}
