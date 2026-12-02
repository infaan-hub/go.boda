import { NextResponse } from "next/server";
import { getSql } from "@goboda/db";
import { verifyCustomerRequest } from "@/lib/customer-auth";
import { emitCustomerRealtimeEvent } from "@/lib/customer-realtime";
import { notifyAllDevicesOfDestructiveAction } from "@/lib/customer-webpush";

export const dynamic = "force-dynamic";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await verifyCustomerRequest(request);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;
  try {
    const sql = getSql(process.env.ADMIN_DATABASE_URL ?? process.env.PARTNER_DATABASE_URL ?? process.env.DATABASE_URL);
    const deleted = await sql`
      DELETE FROM auth.customer_saved_places
      WHERE id = ${id}::uuid AND user_id = ${auth.customer.id}::uuid
      RETURNING id
    `;
    if (deleted.length > 0) {
      emitCustomerRealtimeEvent({ customerId: auth.customer.id, reason: "saved_place_deleted" });
      await notifyAllDevicesOfDestructiveAction();
    }
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json({ error: "PLACE_DELETE_FAILED", message: err instanceof Error ? err.message : "DB error" }, { status: 500 });
  }
}
