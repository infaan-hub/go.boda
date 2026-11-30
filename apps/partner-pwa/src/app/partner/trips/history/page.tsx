import { PartnerTripHistoryList } from "@/components/partner-trip-history";
import { requirePartnerPageData } from "@/lib/partner-page-data";
import { getPartnerTripHistory } from "@/lib/partner-trip-data";

export const dynamic = "force-dynamic";

export default async function PartnerTripHistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const data = await requirePartnerPageData(searchParams);
  const trips = await getPartnerTripHistory(data.partnerId);

  return <PartnerTripHistoryList locale={data.locale} trips={trips} />;
}
