import type { SupportedLocale } from "@goboda/i18n";
import { RiderDriverHomeView } from "@rider-driver/components/rider-driver-home-view";

export default async function RiderDriverHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return <RiderDriverHomeView locale={locale as SupportedLocale} />;
}
