import { NextResponse } from "next/server";
import { getSql } from "@goboda/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();
  const limit = Math.min(30, Math.max(1, Number(searchParams.get("limit") ?? 12) || 12));

  try {
    const sql = getSql(process.env.ADMIN_DATABASE_URL ?? process.env.PARTNER_DATABASE_URL ?? process.env.DATABASE_URL);
    const pattern = q ? `%${q}%` : "%";
    const prefix = q ? `${q}%` : "%";
    const rows = await sql`
      SELECT
        id,
        name_sw AS "nameSw",
        name_en AS "nameEn",
        category,
        area,
        is_kituo AS "isKituo",
        lat,
        lng
      FROM geo.landmarks
      WHERE name_sw ILIKE ${pattern} OR name_en ILIKE ${pattern} OR area ILIKE ${pattern}
      ORDER BY
        CASE WHEN name_en ILIKE ${prefix} OR name_sw ILIKE ${prefix} THEN 0 ELSE 1 END,
        is_kituo DESC,
        category ASC,
        name_en ASC
      LIMIT ${limit}
    `;

    return NextResponse.json({
      count: rows.length,
      landmarks: rows,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: "LANDMARKS_UNAVAILABLE",
        message: err instanceof Error ? err.message : "Database unavailable",
      },
      { status: 503 }
    );
  }
}
