import { NextResponse } from "next/server";
import { clearRiderDriverCookie } from "@rider-driver/lib/rider-driver-auth";

export const dynamic = "force-dynamic";

export async function POST() {
  return NextResponse.json(
    {
      error: "PASSWORD_LOGIN_REQUIRED",
      message: "Phone-only sign-in is disabled. Sign in with your rider/driver username and password.",
    },
    { status: 403 }
  );
}

export async function DELETE() {
  const response = NextResponse.json({ signedOut: true });
  clearRiderDriverCookie(response);
  return response;
}
