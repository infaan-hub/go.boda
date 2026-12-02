"use client";

export interface RiderDriverTripActionResponse {
  error?: string;
  message?: string;
  [key: string]: unknown;
}

/**
 * Posts a riderDriver trip action and normalises API errors into thrown Errors so
 * stage components can show a single inline message instead of duplicating
 * response parsing everywhere.
 */
export async function postRiderDriverTripAction<T extends object = RiderDriverTripActionResponse>(
  body: Record<string, unknown>
): Promise<T> {
  const response = await fetch("/api/rider-driver/trip-action", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

  const payload = (await response.json().catch(() => null)) as
    | (T & RiderDriverTripActionResponse)
    | null;

  if (!response.ok) {
    throw new Error(
      payload?.message ||
        payload?.error ||
        "Could not update the trip. Please try again."
    );
  }

  return (payload ?? ({} as T)) as T;
}
