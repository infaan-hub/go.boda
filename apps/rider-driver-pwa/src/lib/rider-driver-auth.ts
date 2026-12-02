import { NextResponse } from "next/server";
import { jwtVerify, SignJWT } from "jose";

export const RIDER_DRIVER_COOKIE_NAME = "goboda_rider_driver_session";
const JWT_ISSUER = "goboda-auth-service";
const JWT_AUDIENCE = "goboda-platform";

export interface RiderDriverSessionUser {
  id: string;
  phone: string;
  name: string;
  role: "BODABODA_RIDER" | "BAJAJI_DRIVER";
  transportType: "BODABODA" | "BAJAJI";
}

function getJwtSecretBytes(): Uint8Array {
  const secret =
    process.env["PARTNER_JWT_SECRET"] ?? process.env["JWT_SECRET"];
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("JWT_SECRET is required in production");
    }
    return new TextEncoder().encode("dev-only-insecure-goboda-jwt-secret");
  }
  return new TextEncoder().encode(secret);
}

export function normalizeTzPhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("255")) return `+${digits}`;
  if (digits.startsWith("0") && digits.length === 10) {
    return `+255${digits.slice(1)}`;
  }
  return `+${digits}`;
}

export async function signRiderDriverSessionToken(
  riderDriver: RiderDriverSessionUser
): Promise<string> {
  return new SignJWT({
    role: riderDriver.role,
    phone: riderDriver.phone,
    name: riderDriver.name,
    transportType: riderDriver.transportType,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(riderDriver.id)
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("24h")
    .sign(getJwtSecretBytes());
}

function parseCookieHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    if (part.slice(0, eq).trim() === name) {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return null;
}

export async function readRiderDriverSessionToken(
  token: string
): Promise<RiderDriverSessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecretBytes(), {
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
    if (
      !payload.sub ||
      (payload.role !== "BODABODA_RIDER" && payload.role !== "BAJAJI_DRIVER")
    ) {
      return null;
    }
    const role = payload.role as "BODABODA_RIDER" | "BAJAJI_DRIVER";
    return {
      id: payload.sub,
      phone: typeof payload.phone === "string" ? payload.phone : "",
      name: typeof payload.name === "string" ? payload.name : "Go.boda Operator",
      role,
      transportType: role === "BAJAJI_DRIVER" ? "BAJAJI" : "BODABODA",
    };
  } catch {
    return null;
  }
}

export async function verifyRiderDriverRequest(
  request: Request
): Promise<
  | { ok: true; riderDriver: RiderDriverSessionUser }
  | { ok: false; response: NextResponse }
> {
  const authHeader = request.headers.get("authorization");
  let token: string | null = null;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.slice(7).trim();
  }
  if (!token) {
    token = parseCookieHeader(request.headers.get("cookie"), RIDER_DRIVER_COOKIE_NAME);
  }
  if (!token) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "RIDER_DRIVER_AUTH_REQUIRED", message: "Rider/driver sign-in required." },
        { status: 401 }
      ),
    };
  }

  const riderDriver = await readRiderDriverSessionToken(token);
  if (!riderDriver) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "RIDER_DRIVER_SESSION_INVALID" },
        { status: 401 }
      ),
    };
  }

  return { ok: true, riderDriver };
}

export function attachRiderDriverCookie(response: NextResponse, token: string): void {
  response.cookies.set({
    name: RIDER_DRIVER_COOKIE_NAME,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24,
  });
}

export function clearRiderDriverCookie(response: NextResponse): void {
  response.cookies.set({
    name: RIDER_DRIVER_COOKIE_NAME,
    value: "",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
