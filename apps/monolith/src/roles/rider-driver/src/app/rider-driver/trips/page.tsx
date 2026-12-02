import { RiderDriverTripWorkflowView } from "@rider-driver/components/rider-driver-trip-workflow-view";
import { requireRiderDriverPageData } from "@rider-driver/lib/rider-driver-page-data";

export default async function RiderDriverTripsPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const data = await requireRiderDriverPageData(searchParams);

  return <RiderDriverTripWorkflowView locale={data.locale} stage="queue" />;
}
