import { NextResponse } from "next/server";
import { getSql } from "@goboda/db";
import {
  CUSTOMER_COOKIE_NAME,
  signCustomerSessionToken,
} from "@/lib/customer-auth";

export const dynamic = "force-dynamic";

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v3/userinfo";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const error = searchParams.get("error");

  if (error) {
    return NextResponse.redirect(new URL("/login?error=google", request.url));
  }
  if (!code) {
    return NextResponse.redirect(new URL("/login?error=missing_code", request.url));
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI ??
    `${new URL(request.url).origin}/api/customer/auth/google/callback`;

  if (!clientId || !clientSecret) {
    return NextResponse.redirect(new URL("/login?error=config", request.url));
  }

  try {
    // Exchange authorization code for tokens
    const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) {
      return NextResponse.redirect(new URL("/login?error=token", request.url));
    }
    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    const accessToken = tokenJson.access_token;
    if (!accessToken) {
      return NextResponse.redirect(new URL("/login?error=no_token", request.url));
    }

    // Fetch user info
    const userRes = await fetch(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!userRes.ok) {
      return NextResponse.redirect(new URL("/login?error=userinfo", request.url));
    }
    const user = (await userRes.json()) as {
      sub: string;
      email?: string;
      name?: string;
      picture?: string;
    };

    const email = user.email ?? `${user.sub}@google.local`;
    const name = user.name ?? "Go.boda Customer";

    const sql = getSql(process.env.DATABASE_URL ?? process.env.PARTNER_DATABASE_URL);

    // Find existing user by email
    const existing = (await sql`
      SELECT id, phone, name, role
      FROM auth.users
      WHERE email = ${email}
      LIMIT 1
    `) as Array<{ id: string; phone: string | null; name: string; role: string }>;

    let userId: string;
    let phone: string;
    let displayName: string;

    if (existing[0]) {
      userId = existing[0].id;
      phone = existing[0].phone ?? "";
      displayName = existing[0].name || name;
      // Ensure customer profile exists
      await sql`
        INSERT INTO auth.customer_profiles (user_id, display_name, email)
        VALUES (${userId}::uuid, ${displayName}, ${email})
        ON CONFLICT (user_id) DO UPDATE SET
          display_name = COALESCE(auth.customer_profiles.display_name, EXCLUDED.display_name),
          email = COALESCE(auth.customer_profiles.email, EXCLUDED.email),
          updated_at = NOW()
      `.catch(() => null);
    } else {
      // Create new user
      const inserted = (await sql`
        INSERT INTO auth.users (phone, email, name, role, status, username)
        VALUES (${null}, ${email}, ${name}, 'CUSTOMER', 'ACTIVE', ${email})
        RETURNING id
      `) as Array<{ id: string }>;
      userId = inserted[0]!.id;
      phone = "";
      displayName = name;
      await sql`
        INSERT INTO auth.customer_profiles (user_id, display_name, email)
        VALUES (${userId}::uuid, ${displayName}, ${email})
        ON CONFLICT (user_id) DO NOTHING
      `.catch(() => null);
    }

    const token = await signCustomerSessionToken({
      id: userId,
      phone,
      name: displayName,
      role: "CUSTOMER",
    });

    const response = NextResponse.redirect(new URL("/", request.url));
    response.cookies.set({
      name: CUSTOMER_COOKIE_NAME,
      value: token,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return response;
  } catch (err) {
    console.error("Google callback error:", err);
    return NextResponse.redirect(new URL("/login?error=server", request.url));
  }
}
