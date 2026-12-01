import { PartnerHomeView } from "@/components/partner-home-view";
import { requirePartnerPageData } from "@/lib/partner-page-data";

export default async function PartnerEarningsPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const data = await requirePartnerPageData(searchParams);

  return (
    <PartnerHomeView
      page="earnings"
      locale={data.locale}
      partnerName={data.partnerName}
      partnerTransportType={data.partnerTransportType}
      partnerIsOnline={data.partnerIsOnline}
      partnerPlateNumber={data.partnerPlateNumber}
      partnerKituo={data.partnerKituo}
    />
  );
}
