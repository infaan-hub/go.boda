import { RiderDriverNotificationsView } from "@/components/rider-driver-notifications-view";
import { requireRiderDriverPageData } from "@/lib/rider-driver-page-data";

export default async function RiderDriverNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const data = await requireRiderDriverPageData(searchParams);

  return (
    <RiderDriverNotificationsView
      locale={data.locale}
      riderDriverTransportType={data.riderDriverTransportType}
    />
  );
}
