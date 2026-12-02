import { NextResponse, type NextRequest } from "next/server";
import {
  RIDER_DRIVER_COOKIE_NAME,
  readRiderDriverSessionToken,
} from "./lib/rider-driver-auth";

const PROTECTED_RIDER_DRIVER_PAGES = new Set([
  "/rider-driver/shift",
  "/rider-driver/hotspots",
  "/rider-driver/trips",
  "/rider-driver/tripshistory",
  "/rider-driver/earnings",
  "/rider-driver/kyc",
  "/rider-driver/notifications",
  "/rider-driver/profile",
]);

function applyLocale(response: NextResponse, lang: string | null): NextResponse {
  if (lang === "sw" || lang === "en") {
    response.cookies.set("NEXT_LOCALE", lang, {
      path: "/",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return response;
}

async function hasRiderDriverSession(request: NextRequest): Promise<boolean> {
  const token = request.cookies.get(RIDER_DRIVER_COOKIE_NAME)?.value;
  if (!token) return false;
  return (await readRiderDriverSessionToken(token)) !== null;
}

export async function middleware(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const trimmedPath = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const lang = searchParams.get("lang");

  // Legacy /en or /sw root -> set cookie and redirect to /rider-driver/shift or /rider-driver/login
  if (trimmedPath === "/en" || trimmedPath === "/sw") {
    const loc = trimmedPath === "/sw" ? "sw" : "en";
    const authed = await hasRiderDriverSession(request);
    const target = request.nextUrl.clone();
    target.pathname = authed ? "/rider-driver/shift" : "/rider-driver/login";
    return applyLocale(NextResponse.redirect(target), loc);
  }

  // Strip /en/* or /sw/* from any path -> set cookie and redirect cleanly
  if (trimmedPath.startsWith("/en/") || trimmedPath.startsWith("/sw/")) {
    const loc = trimmedPath.startsWith("/sw/") ? "sw" : "en";
    const stripped = trimmedPath.slice(3) || "/";
    const target = request.nextUrl.clone();
    if (
      stripped === "/login" ||
      stripped === "/register" ||
      stripped === "/rider-driver/register"
    ) {
      target.pathname = "/rider-driver/login";
    } else if (stripped === "/dashboard" || stripped === "/rider-driver/dashboard") {
      target.pathname = "/rider-driver/shift";
    } else {
      target.pathname = stripped;
    }
    return applyLocale(NextResponse.redirect(target), loc);
  }

  if (trimmedPath === "/safety" || trimmedPath === "/rider-driver/safety") {
    return applyLocale(NextResponse.next(), lang);
  }

  // Root, legacy dashboard, and shortcut aliases -> canonical /rider-driver/shift or /rider-driver/login
  if (
    trimmedPath === "/" ||
    trimmedPath === "/rider-driver" ||
    trimmedPath === "/login" ||
    trimmedPath === "/register" ||
    trimmedPath === "/rider-driver/register" ||
    trimmedPath === "/dashboard" ||
    trimmedPath === "/rider-driver/dashboard"
  ) {
    const authed = await hasRiderDriverSession(request);
    return applyLocale(
      NextResponse.redirect(
        new URL(authed ? "/rider-driver/shift" : "/rider-driver/login", request.url)
      ),
      lang
    );
  }

  if (trimmedPath === "/rider-driver/login") {
    const authed = await hasRiderDriverSession(request);
    if (authed) {
      return applyLocale(
        NextResponse.redirect(new URL("/rider-driver/shift", request.url)),
        lang
      );
    }
    return applyLocale(NextResponse.next(), lang);
  }

  if (
    PROTECTED_RIDER_DRIVER_PAGES.has(trimmedPath) ||
    trimmedPath.startsWith("/rider-driver/trips/")
  ) {
    const authed = await hasRiderDriverSession(request);
    if (!authed) {
      return applyLocale(
        NextResponse.redirect(new URL("/rider-driver/login", request.url)),
        lang
      );
    }
    return applyLocale(NextResponse.next(), lang);
  }

  return applyLocale(NextResponse.next(), lang);
}

export const config = {
  runtime: "nodejs",
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
