import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

// Load .env.local so Neon DATABASE_URL & JWT_SECRET are active
const envPath = resolve(process.cwd(), ".env.local");
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim().replace(/^"(.*)"$/, "$1");
    if (!process.env[k]) process.env[k] = v;
  }
}

const { getSql, verifyPassword } = await import("../packages/db/dist/index.js");

const PORTS = {
  customer: 3110,
  riderDriver: 3110,
  admin: 3110,
};

const stamp = String(Date.now()).slice(-7);
const TEST_RIDER_DRIVER = {
  username: `auth_test_${stamp}`,
  password: "RiderDriverPass123!",
  phone: `+2557799${stamp.slice(-5)}`,
  fullName: "Auth Flow Test Rider",
  plate: `Z ${stamp.slice(-3)} AFT`,
  homeKituo: "Darajani Test Stage",
  nationalIdNo: `19900101-${stamp}-00001-12`,
  licenseNo: `ZN-A-${stamp}`,
  vehicleModel: "Honda CG 125",
  vehicleColor: "Red",
  payoutMobileNumber: `+2557799${stamp.slice(-5)}`,
};
const TEST_CUSTOMER = {
  name: "Auth Flow Test Customer",
  phone: `+2557788${stamp.slice(-5)}`,
  password: "CustomerPass123!",
};
const PHONE_ONLY_RIDER_DRIVER_PHONE = `+2557755${stamp.slice(-5)}`;

const children = [];
let riderDriverUserId = null;
let secondRiderDriverUserId = null;
let customerUserId = null;

function startNextApp(appDir, port) {
  const nextBin = resolve(process.cwd(), appDir, "node_modules/next/dist/bin/next");
  const child = spawn(
    process.execPath,
    [nextBin, "start", "-p", String(port), "-H", "127.0.0.1"],
    {
      cwd: resolve(process.cwd(), appDir),
      env: { ...process.env, NODE_ENV: "production" },
      stdio: ["ignore", "pipe", "pipe"],
    }
  );
  child.stdout.on("data", () => {});
  child.stderr.on("data", () => {});
  children.push(child);
  return child;
}

async function waitForHttp(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, { redirect: "manual" });
      if (res.status > 0) return;
    } catch {
      // still booting
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function extractCookie(res, name) {
  const raw = res.headers.get("set-cookie") || "";
  const match = raw.match(new RegExp(`${name}=([^;]+)`));
  return match ? `${name}=${match[1]}` : null;
}

async function cleanup() {
  const sql = getSql();
  for (const uid of [riderDriverUserId, secondRiderDriverUserId].filter(Boolean)) {
    await sql`DELETE FROM safety.trusted_contacts WHERE owner_key = ${uid}`.catch(() => null);
    await sql`DELETE FROM notif.push_subscriptions WHERE user_id = ${uid}::uuid`.catch(() => null);
    await sql`DELETE FROM notif.messages WHERE user_id = ${uid}::uuid`.catch(() => null);
    await sql`DELETE FROM finance.wallet_accounts WHERE owner_id = ${uid}::uuid`.catch(() => null);
    await sql`DELETE FROM operator.profiles WHERE user_id = ${uid}::uuid`.catch(() => null);
    await sql`DELETE FROM auth.users WHERE id = ${uid}::uuid`.catch(() => null);
  }
  if (customerUserId) {
    await sql`DELETE FROM safety.trusted_contacts WHERE owner_key = ${customerUserId}`.catch(() => null);
    await sql`DELETE FROM auth.users WHERE id = ${customerUserId}::uuid`.catch(() => null);
  }
  await sql`DELETE FROM auth.users WHERE phone = ${PHONE_ONLY_RIDER_DRIVER_PHONE}`.catch(() => null);
}

try {
  console.log("0. Booting the Go.boda monolith production server...");
  startNextApp("apps/monolith", PORTS.customer);

  const custUrl = `http://127.0.0.1:${PORTS.customer}`;
  const riderDriverUrl = `http://127.0.0.1:${PORTS.riderDriver}`;
  const admUrl = `http://127.0.0.1:${PORTS.admin}`;

  await Promise.all([
    waitForHttp(`${custUrl}/login`),
    waitForHttp(`${riderDriverUrl}/rider-driver/login`),
    waitForHttp(`${admUrl}/admin/login`),
  ]);
  console.log("   Servers are up.");

  /* ================= ADMIN ================= */
  console.log("\n1. Admin: unauthenticated gating");
  const admDashAnon = await fetch(`${admUrl}/admin/dashboard`, { redirect: "manual" });
  assert.equal(admDashAnon.status, 307, "anon /admin/dashboard must redirect");
  assert.ok(
    (admDashAnon.headers.get("location") || "").endsWith("/admin/login"),
    "anon /admin/dashboard -> /admin/login"
  );

  const admRootAnon = await fetch(`${admUrl}/`, { redirect: "manual" });
  assert.equal(admRootAnon.status, 200, "monolith / remains the customer homepage");

  console.log("2. Admin: wrong credentials rejected");
  const admBad = await fetch(`${admUrl}/api/ops/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "admin504", password: "wrong-password" }),
  });
  assert.equal(admBad.status, 401, "wrong admin password -> 401");
  assert.equal(extractCookie(admBad, "goboda_admin_session"), null);

  console.log("3. Admin: admin504 / Admin009@504 login");
  const admLogin = await fetch(`${admUrl}/api/ops/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "admin504", password: "Admin009@504" }),
  });
  assert.equal(admLogin.status, 200, "admin login -> 200");
  const admJson = await admLogin.json();
  assert.equal(admJson.authenticated, true);
  assert.equal(admJson.admin.role, "ADMIN");
  const admCookie = extractCookie(admLogin, "goboda_admin_session");
  assert.ok(admCookie, "admin session cookie set");

  const admDashAuthed = await fetch(`${admUrl}/admin/dashboard`, {
    redirect: "manual",
    headers: { cookie: admCookie },
  });
  assert.equal(admDashAuthed.status, 200, "authed /admin/dashboard -> 200");

  const admLoginAuthed = await fetch(`${admUrl}/admin/login`, {
    redirect: "manual",
    headers: { cookie: admCookie },
  });
  assert.equal(admLoginAuthed.status, 307, "authed /admin/login redirects");
  assert.ok((admLoginAuthed.headers.get("location") || "").endsWith("/admin/dashboard"));

  console.log("4. Admin: session /me + logout");
  const admMe = await fetch(`${admUrl}/api/ops/auth/me`, { headers: { cookie: admCookie } });
  assert.equal(admMe.status, 200);
  assert.equal((await admMe.json()).authenticated, true);

  /* ================= RIDER_DRIVER ================= */
  console.log("\n5. RiderDriver: unauthenticated gating");
  for (const protectedRoute of [
    "/rider-driver/shift",
    "/rider-driver/hotspots",
    "/rider-driver/trips",
    "/rider-driver/earnings",
    "/rider-driver/kyc",
    "/rider-driver/notifications",
    "/rider-driver/dashboard",
  ]) {
    const anonRes = await fetch(`${riderDriverUrl}${protectedRoute}`, { redirect: "manual" });
    assert.equal(anonRes.status, 307, `anon ${protectedRoute} must redirect`);
    assert.ok(
      (anonRes.headers.get("location") || "").endsWith("/rider-driver/login"),
      `anon ${protectedRoute} -> /rider-driver/login`
    );
  }

  const riderDriverLoginPage = await fetch(`${riderDriverUrl}/rider-driver/login`, { redirect: "manual" });
  assert.equal(riderDriverLoginPage.status, 200, "/rider-driver/login renders 200");

  const riderDriverRegisterPage = await fetch(`${riderDriverUrl}/rider-driver/register`, { redirect: "manual" });
  assert.equal(riderDriverRegisterPage.status, 307, "/rider-driver/register redirects to /rider-driver/login");
  assert.ok((riderDriverRegisterPage.headers.get("location") || "").endsWith("/rider-driver/login"));

  console.log("6. RiderDriver: registration requires valid admin credentials");
  const regNoAdmin = await fetch(`${riderDriverUrl}/api/rider-driver/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      adminUsername: "admin504",
      adminPassword: "nope",
      username: TEST_RIDER_DRIVER.username,
      password: TEST_RIDER_DRIVER.password,
      fullName: TEST_RIDER_DRIVER.fullName,
      phone: TEST_RIDER_DRIVER.phone,
      transportType: "BODABODA",
      plateNumber: TEST_RIDER_DRIVER.plate,
      homeKituo: TEST_RIDER_DRIVER.homeKituo,
      nationalIdNo: TEST_RIDER_DRIVER.nationalIdNo,
      licenseNo: TEST_RIDER_DRIVER.licenseNo,
      vehicleModel: TEST_RIDER_DRIVER.vehicleModel,
      vehicleColor: TEST_RIDER_DRIVER.vehicleColor,
      payoutMobileNumber: TEST_RIDER_DRIVER.payoutMobileNumber,
      helmetVerified: true,
    }),
  });
  assert.equal(regNoAdmin.status, 403, "bad admin password -> 403");

  console.log("7. RiderDriver: admin registers a new rider with full info");
  const regRes = await fetch(`${riderDriverUrl}/api/rider-driver/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      adminUsername: "admin504",
      adminPassword: "Admin009@504",
      username: TEST_RIDER_DRIVER.username,
      password: TEST_RIDER_DRIVER.password,
      fullName: TEST_RIDER_DRIVER.fullName,
      phone: TEST_RIDER_DRIVER.phone,
      transportType: "BODABODA",
      plateNumber: TEST_RIDER_DRIVER.plate,
      homeKituo: TEST_RIDER_DRIVER.homeKituo,
      nationalIdNo: TEST_RIDER_DRIVER.nationalIdNo,
      licenseNo: TEST_RIDER_DRIVER.licenseNo,
      vehicleModel: TEST_RIDER_DRIVER.vehicleModel,
      vehicleColor: TEST_RIDER_DRIVER.vehicleColor,
      payoutMobileNumber: TEST_RIDER_DRIVER.payoutMobileNumber,
      helmetVerified: true,
    }),
  });
  const regJson = await regRes.json();
  assert.equal(regRes.status, 201, `riderDriver register -> 201 (got ${regRes.status}: ${JSON.stringify(regJson)})`);
  assert.equal(regJson.registered, true);
  assert.equal(regJson.riderDriver.username, TEST_RIDER_DRIVER.username);
  assert.equal(regJson.riderDriver.role, "BODABODA_RIDER");
  riderDriverUserId = regJson.riderDriver.id;
  assert.ok(riderDriverUserId, "riderDriver user id returned");

  const sql = getSql();
  const riderDriverRows = await sql`
    SELECT u.username, u.role, u.password_hash AS "passwordHash",
           p.kyc_status AS "kycStatus", p.plate_number AS "plateNumber",
           p.full_name AS "fullName", p.helmet_verified AS "helmetVerified",
           p.payout_mobile_number AS "payoutPhone"
    FROM auth.users u
    JOIN operator.profiles p ON p.user_id = u.id
    WHERE u.id = ${riderDriverUserId}::uuid
  `;
  assert.equal(riderDriverRows.length, 1, "riderDriver profile row exists");
  assert.equal(riderDriverRows[0].username, TEST_RIDER_DRIVER.username);
  assert.equal(riderDriverRows[0].role, "BODABODA_RIDER");
  assert.equal(riderDriverRows[0].kycStatus, "APPROVED");
  assert.equal(riderDriverRows[0].plateNumber, TEST_RIDER_DRIVER.plate);
  assert.ok(riderDriverRows[0].passwordHash.startsWith("scrypt$"), "password stored hashed");
  assert.equal(verifyPassword(TEST_RIDER_DRIVER.password, riderDriverRows[0].passwordHash), true);

  console.log("8. RiderDriver: wrong password rejected");
  const riderDriverBadLogin = await fetch(`${riderDriverUrl}/api/rider-driver/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: TEST_RIDER_DRIVER.username, password: "wrong" }),
  });
  assert.equal(riderDriverBadLogin.status, 401, "wrong riderDriver password -> 401");

  console.log("9. RiderDriver: username/password login -> dedicated pages (/rider-driver/shift, /earnings, /kyc, /safety)");
  const riderDriverLogin = await fetch(`${riderDriverUrl}/api/rider-driver/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      username: TEST_RIDER_DRIVER.username,
      password: TEST_RIDER_DRIVER.password,
    }),
  });
  const riderDriverLoginJson = await riderDriverLogin.json();
  assert.equal(riderDriverLogin.status, 200, `riderDriver login -> 200 (got ${riderDriverLogin.status}: ${JSON.stringify(riderDriverLoginJson)})`);
  assert.equal(riderDriverLoginJson.authenticated, true);
  assert.equal(riderDriverLoginJson.riderDriver.transportType, "BODABODA");
  const riderDriverCookie = extractCookie(riderDriverLogin, "goboda_rider_driver_session");
  assert.ok(riderDriverCookie, "riderDriver session cookie set");

  for (const subPage of [
    "/rider-driver/shift",
    "/rider-driver/hotspots",
    "/rider-driver/trips",
    "/rider-driver/earnings",
    "/rider-driver/kyc",
    "/rider-driver/notifications",
    "/rider-driver/safety",
  ]) {
    const subRes = await fetch(`${riderDriverUrl}${subPage}`, {
      redirect: "manual",
      headers: { cookie: riderDriverCookie },
    });
    assert.equal(subRes.status, 200, `authed ${subPage} -> 200`);
    const subHtml = await subRes.text();
    assert.ok(
      subHtml.includes('href="/rider-driver/shift"') &&
        subHtml.includes('href="/rider-driver/hotspots"') &&
        subHtml.includes('href="/rider-driver/trips"') &&
        subHtml.includes('href="/rider-driver/earnings"') &&
        subHtml.includes('href="/rider-driver/kyc"') &&
        subHtml.includes('href="/rider-driver/notifications"') &&
        subHtml.includes('href="/rider-driver/safety"'),
      `${subPage} renders all 7 dedicated sidebar links`
    );
    assert.ok(
      !subHtml.includes("Commission Float") && !subHtml.includes(">Wallet<"),
      `${subPage} has wallet feature removed`
    );
    if (subPage === "/rider-driver/shift") {
      assert.ok(
        subHtml.includes(TEST_RIDER_DRIVER.fullName),
        "riderDriver shift page renders the registered riderDriver name"
      );
    }
  }

  console.log("9b. RiderDriver: live APIs (hotspots, trips, compliance renewal, Web Push, notifications, realtime WS/SSE)");
  const hotspotsRes = await fetch(`${riderDriverUrl}/api/rider-driver/hotspots`, {
    headers: { cookie: riderDriverCookie },
  });
  assert.equal(hotspotsRes.status, 200, "/api/rider-driver/hotspots -> 200");
  const hotspotsJson = await hotspotsRes.json();
  assert.equal(hotspotsJson.transportType, "BODABODA");
  assert.ok(Array.isArray(hotspotsJson.hotspots) && hotspotsJson.hotspots.length > 0, "returns live Unguja vituo");

  const tripsRes = await fetch(`${riderDriverUrl}/api/rider-driver/trips?range=all&status=ALL`, {
    headers: { cookie: riderDriverCookie },
  });
  assert.equal(tripsRes.status, 200, "/api/rider-driver/trips -> 200");
  const tripsJson = await tripsRes.json();
  assert.equal(tripsJson.transportType, "BODABODA");
  assert.ok(Array.isArray(tripsJson.trips), "returns trips array");

  const nextYear = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const compPost = await fetch(`${riderDriverUrl}/api/rider-driver/compliance`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: riderDriverCookie },
    body: JSON.stringify({
      licenseExpiry: nextYear,
      insuranceExpiry: nextYear,
      renewedDocType: "DRIVING_LICENSE",
      renewedFileName: "renewed-license.jpg",
    }),
  });
  assert.equal(compPost.status, 200, "POST /api/rider-driver/compliance -> 200");
  const compJson = await compPost.json();
  assert.equal(compJson.updated, true);
  assert.equal(compJson.expiries.license.bucket, "30D");

  const pushSubRes = await fetch(`${riderDriverUrl}/api/rider-driver/push/subscribe`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: riderDriverCookie },
    body: JSON.stringify({
      endpoint: `https://fcm.googleapis.com/fcm/send/test-${stamp}`,
      keys: {
        p256dh: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U",
        auth: "tBHItJI5svbpez7KI4CCXg",
      },
      userAgent: "auth-flow-test",
    }),
  });
  assert.equal(pushSubRes.status, 201, "POST /api/rider-driver/push/subscribe -> 201");
  assert.equal((await pushSubRes.json()).subscribed, true);

  const testPushRes = await fetch(`${riderDriverUrl}/api/rider-driver/notifications`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: riderDriverCookie },
    body: JSON.stringify({ action: "SEND_TEST_PUSH", locale: "en" }),
  });
  assert.equal(testPushRes.status, 201, "POST /api/rider-driver/notifications SEND_TEST_PUSH -> 201");

  const notifsRes = await fetch(`${riderDriverUrl}/api/rider-driver/notifications`, {
    headers: { cookie: riderDriverCookie },
  });
  assert.equal(notifsRes.status, 200);
  const notifsJson = await notifsRes.json();
  assert.ok(notifsJson.unreadCount >= 1, "new test push notification shows unread");

  const markAllRes = await fetch(`${riderDriverUrl}/api/rider-driver/notifications`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: riderDriverCookie },
    body: JSON.stringify({ action: "MARK_READ", all: true }),
  });
  assert.equal(markAllRes.status, 200);
  const notifsAfter = await (await fetch(`${riderDriverUrl}/api/rider-driver/notifications`, {
    headers: { cookie: riderDriverCookie },
  })).json();
  assert.equal(notifsAfter.unreadCount, 0, "mark all read clears unread count");

  const pushDelRes = await fetch(`${riderDriverUrl}/api/rider-driver/push/subscribe`, {
    method: "DELETE",
    headers: { "content-type": "application/json", cookie: riderDriverCookie },
    body: JSON.stringify({ endpoint: `https://fcm.googleapis.com/fcm/send/test-${stamp}` }),
  });
  assert.equal(pushDelRes.status, 200);

  // Realtime WebSocket non-upgrade local fallback returns clean 426 with SSE fallback URL
  const wsCheck = await fetch(`${riderDriverUrl}/api/rider-driver/realtime/ws`, {
    headers: { cookie: riderDriverCookie },
  });
  assert.equal(wsCheck.status, 426, "plain HTTP /api/rider-driver/realtime/ws returns 426 fallback");
  assert.equal((await wsCheck.json()).fallback, "/api/rider-driver/realtime/stream");

  // Realtime SSE stream immediately emits initial snapshot event
  const sseAbort = new AbortController();
  const sseRes = await fetch(`${riderDriverUrl}/api/rider-driver/realtime/stream`, {
    headers: { cookie: riderDriverCookie },
    signal: sseAbort.signal,
  });
  assert.equal(sseRes.status, 200, "GET /api/rider-driver/realtime/stream -> 200");
  assert.ok(
    (sseRes.headers.get("content-type") || "").includes("text/event-stream"),
    "SSE content-type is text/event-stream"
  );
  const reader = sseRes.body.getReader();
  const firstChunk = await reader.read();
  const decoded = new TextDecoder().decode(firstChunk.value || new Uint8Array());
  sseAbort.abort();
  assert.ok(
    decoded.includes("event: snapshot") && decoded.includes(TEST_RIDER_DRIVER.plate),
    "SSE stream emits initial live riderDriver snapshot"
  );

  const riderDriverDashRedirect = await fetch(`${riderDriverUrl}/rider-driver/dashboard`, {
    redirect: "manual",
    headers: { cookie: riderDriverCookie },
  });
  assert.equal(riderDriverDashRedirect.status, 307, "authed /rider-driver/dashboard redirects to /rider-driver/shift");
  assert.ok((riderDriverDashRedirect.headers.get("location") || "").endsWith("/rider-driver/shift"));

  const riderDriverLoginAuthed = await fetch(`${riderDriverUrl}/rider-driver/login`, {
    redirect: "manual",
    headers: { cookie: riderDriverCookie },
  });
  assert.equal(riderDriverLoginAuthed.status, 307, "authed /rider-driver/login redirects");
  assert.ok((riderDriverLoginAuthed.headers.get("location") || "").endsWith("/rider-driver/shift"));

  console.log("10. RiderDriver: duplicate plate rejected");
  const dupRes = await fetch(`${riderDriverUrl}/api/rider-driver/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      adminUsername: "admin504",
      adminPassword: "Admin009@504",
      username: `${TEST_RIDER_DRIVER.username}_2`,
      password: TEST_RIDER_DRIVER.password,
      fullName: "Duplicate Plate Rider",
      phone: `${TEST_RIDER_DRIVER.phone}9`,
      transportType: "BODABODA",
      plateNumber: TEST_RIDER_DRIVER.plate,
      homeKituo: TEST_RIDER_DRIVER.homeKituo,
      nationalIdNo: TEST_RIDER_DRIVER.nationalIdNo,
      licenseNo: TEST_RIDER_DRIVER.licenseNo,
      vehicleModel: TEST_RIDER_DRIVER.vehicleModel,
      vehicleColor: TEST_RIDER_DRIVER.vehicleColor,
      payoutMobileNumber: TEST_RIDER_DRIVER.payoutMobileNumber,
    }),
  });
  assert.equal(dupRes.status, 409, "duplicate plate -> 409");

  console.log("10b. RiderDriver: duplicate phone/username rejected without overwriting current operator");
  const dupPhoneRes = await fetch(`${riderDriverUrl}/api/rider-driver/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      adminUsername: "admin504",
      adminPassword: "Admin009@504",
      username: `${TEST_RIDER_DRIVER.username}_new`,
      password: TEST_RIDER_DRIVER.password,
      fullName: "Attempt Overwrite By Phone",
      phone: TEST_RIDER_DRIVER.phone,
      transportType: "BAJAJI",
      plateNumber: `Z ${stamp.slice(-3)} OV1`,
      homeKituo: "Michenzani",
      nationalIdNo: `19910101-${stamp}-00002-12`,
      licenseNo: `ZN-B-${stamp}`,
      vehicleModel: "TVS King",
      vehicleColor: "Yellow",
      payoutMobileNumber: TEST_RIDER_DRIVER.payoutMobileNumber,
    }),
  });
  assert.equal(dupPhoneRes.status, 409, "duplicate phone on /api/rider-driver/register -> 409");

  const dupOpsUsernameRes = await fetch(`${admUrl}/api/ops/operators/register`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: admCookie },
    body: JSON.stringify({
      username: TEST_RIDER_DRIVER.username,
      password: TEST_RIDER_DRIVER.password,
      fullName: "Attempt Overwrite By Username",
      phone: `+2557777${stamp.slice(-5)}`,
      transportType: "BAJAJI",
      plateNumber: `Z ${stamp.slice(-3)} OV2`,
      homeKituo: "Michenzani",
      nationalIdNo: `19910101-${stamp}-00003-12`,
      licenseNo: `ZN-C-${stamp}`,
      vehicleModel: "TVS King",
      vehicleColor: "Yellow",
      payoutMobileNumber: `+2557777${stamp.slice(-5)}`,
    }),
  });
  assert.equal(dupOpsUsernameRes.status, 409, "duplicate username on /api/ops/operators/register -> 409");

  console.log("10c. Multi-operator non-overwrite & per-user privacy isolation (Rider vs Driver vs Admin)");
  const secondDriver = {
    username: `auth_drv_${stamp}`,
    password: "DriverPass123!",
    phone: `+2557766${stamp.slice(-5)}`,
    fullName: "Auth Flow Test Bajaji Driver",
    plate: `Z ${stamp.slice(-3)} DRV`,
  };
  const regSecondRes = await fetch(`${admUrl}/api/ops/operators/register`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: admCookie },
    body: JSON.stringify({
      username: secondDriver.username,
      password: secondDriver.password,
      fullName: secondDriver.fullName,
      phone: secondDriver.phone,
      transportType: "BAJAJI",
      plateNumber: secondDriver.plate,
      homeKituo: "Forodhani",
      nationalIdNo: `19920202-${stamp}-00004-12`,
      licenseNo: `ZN-D-${stamp}`,
      vehicleModel: "Bajaj RE",
      vehicleColor: "Blue",
      payoutMobileNumber: secondDriver.phone,
      helmetVerified: false,
    }),
  });
  const regSecondJson = await regSecondRes.json();
  assert.equal(regSecondRes.status, 201, `registering 2nd operator -> 201 (got ${regSecondRes.status}: ${JSON.stringify(regSecondJson)})`);
  secondRiderDriverUserId = regSecondJson.operator.id;
  assert.ok(secondRiderDriverUserId && secondRiderDriverUserId !== riderDriverUserId, "second operator gets distinct user id");

  // Both operators remain visible in Admin overview
  const opsOverviewRes = await fetch(`${admUrl}/api/ops/overview`, { headers: { cookie: admCookie } });
  assert.equal(opsOverviewRes.status, 200);
  const opsOverviewJson = await opsOverviewRes.json();
  const opIds = new Set((opsOverviewJson.operators || []).map((o) => o.id));
  assert.ok(opIds.has(riderDriverUserId) && opIds.has(secondRiderDriverUserId), "Admin sees BOTH registered operators without either disappearing");

  // Rider adds a private trusted contact
  const addTrustedRes = await fetch(`${riderDriverUrl}/api/rider-driver/safety/trusted-contacts`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: riderDriverCookie },
    body: JSON.stringify({
      contactName: "Private Rider Kin",
      contactPhone: "+255771112233",
      relationship: "Family",
      autoShareTrips: true,
    }),
  });
  assert.equal(addTrustedRes.status, 201);

  // Driver logs in and must ONLY see own profile/notifications/trusted-contacts
  const drvLoginRes = await fetch(`${riderDriverUrl}/api/rider-driver/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: secondDriver.username, password: secondDriver.password }),
  });
  assert.equal(drvLoginRes.status, 200);
  const drvCookie = extractCookie(drvLoginRes, "goboda_rider_driver_session");
  assert.ok(drvCookie);

  const drvStateJson = await (await fetch(`${riderDriverUrl}/api/rider-driver/state`, { headers: { cookie: drvCookie } })).json();
  assert.equal(drvStateJson.profile.plateNumber, secondDriver.plate);
  assert.notEqual(drvStateJson.profile.plateNumber, TEST_RIDER_DRIVER.plate);

  const drvNotifsJson = await (await fetch(`${riderDriverUrl}/api/rider-driver/notifications`, { headers: { cookie: drvCookie } })).json();
  const leakedNotif = (drvNotifsJson.notifications || []).find(
    (n) => n.eventSubject === "riderDriver.test_push" && String(n.body || "").includes(TEST_RIDER_DRIVER.fullName)
  );
  assert.equal(leakedNotif, undefined, "Driver must not see Rider's personal push notification");

  const drvTrustedJson = await (await fetch(`${riderDriverUrl}/api/rider-driver/safety/trusted-contacts`, { headers: { cookie: drvCookie } })).json();
  assert.equal((drvTrustedJson.contacts || []).length, 0, "Driver sees 0 trusted contacts (not Rider's contacts)");

  // UUID IDOR blocked when unauthenticated
  const idorContacts = await (await fetch(`${riderDriverUrl}/api/rider-driver/safety/trusted-contacts?ownerKey=${riderDriverUserId}`)).json();
  assert.equal((idorContacts.contacts || []).length, 0, "Unauthenticated UUID lookup on trusted-contacts returns empty");

  // Fellow role blocked from Admin overview & password-protected phone login
  const fellowOpsRes = await fetch(`${admUrl}/api/ops/overview`, { headers: { cookie: drvCookie } });
  assert.equal(fellowOpsRes.status, 401, "Fellow operator cookie cannot access /api/ops/overview");

  const phoneHijackRes = await fetch(`${riderDriverUrl}/api/rider-driver/auth`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ phone: TEST_RIDER_DRIVER.phone, name: "Hijacker", transportType: "BODABODA" }),
  });
  assert.equal(phoneHijackRes.status, 403, "Phone-only /api/rider-driver/auth cannot hijack a password-registered operator");
  assert.equal(extractCookie(phoneHijackRes, "goboda_rider_driver_session"), null, "Phone-only sign-in never issues a rider/driver session");

  const phoneOnlyRegisterRes = await fetch(`${riderDriverUrl}/api/rider-driver/auth`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      phone: PHONE_ONLY_RIDER_DRIVER_PHONE,
      name: "Unverified Phone Account",
      transportType: "BODABODA",
    }),
  });
  assert.equal(phoneOnlyRegisterRes.status, 403, "Phone-only riderDriver registration is disabled");
  assert.equal(extractCookie(phoneOnlyRegisterRes, "goboda_rider_driver_session"), null);
  const phoneOnlyUsers = await getSql()`
    SELECT id FROM auth.users WHERE phone = ${PHONE_ONLY_RIDER_DRIVER_PHONE} LIMIT 1
  `;
  assert.equal(phoneOnlyUsers.length, 0, "Phone-only sign-in does not create an unverified riderDriver account");

  /* ================= CUSTOMER ================= */
  console.log("\n11. Customer: unauthenticated gating");
  const custDashAnon = await fetch(`${custUrl}/dashboard`, { redirect: "manual" });
  assert.equal(custDashAnon.status, 307, "anon /dashboard must redirect");
  assert.ok(
    (custDashAnon.headers.get("location") || "").endsWith("/login"),
    "anon /dashboard -> /login"
  );

  const custRootAnon = await fetch(`${custUrl}/`, { redirect: "manual" });
  assert.equal(custRootAnon.status, 200, "anon / renders home view (200)");

  const custLoginPage = await fetch(`${custUrl}/login`, { redirect: "manual" });
  assert.equal(custLoginPage.status, 200, "/login renders 200");
  const custRegisterPage = await fetch(`${custUrl}/register`, { redirect: "manual" });
  assert.equal(custRegisterPage.status, 200, "/register renders 200");

  console.log("12. Customer: self-registration -> dashboard");
  const custReg = await fetch(`${custUrl}/api/customer/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: TEST_CUSTOMER.name,
      username: `cust_${stamp}`,
      email: `cust_${stamp}@example.com`,
      phone: TEST_CUSTOMER.phone,
      password: TEST_CUSTOMER.password,
      language: "en",
    }),
  });
  const custRegJson = await custReg.json();
  assert.equal(custReg.status, 201, `customer register -> 201 (got ${custReg.status}: ${JSON.stringify(custRegJson)})`);
  assert.equal(custRegJson.registered, true);
  customerUserId = custRegJson.customer.id;
  assert.ok(customerUserId);
  const custCookie = extractCookie(custReg, "goboda_customer_session");
  assert.ok(custCookie, "customer session cookie set on register");

  const custDashAuthed = await fetch(`${custUrl}/dashboard`, {
    redirect: "manual",
    headers: { cookie: custCookie },
  });
  assert.equal(custDashAuthed.status, 200, "authed /dashboard -> 200");
  const custDashHtml = await custDashAuthed.text();
  assert.ok(
    custDashHtml.includes(TEST_CUSTOMER.name),
    "customer dashboard renders the registered customer name"
  );
  assert.ok(
    custDashHtml.includes("Find Your Ride.") &&
      custDashHtml.includes('aria-label="Open sidebar"') &&
      custDashHtml.includes('aria-label="Close sidebar"') &&
      custDashHtml.includes('href="/trips"') &&
      custDashHtml.includes('href="/safety"') &&
      custDashHtml.includes('href="/track"'),
    "customer dashboard renders Find Your Ride. Go. hero and collapsible sidebar links"
  );

  const custRows = await sql`
    SELECT phone, username, role, password_hash AS "passwordHash"
    FROM auth.users WHERE id = ${customerUserId}::uuid
  `;
  assert.equal(custRows.length, 1);
  assert.equal(custRows[0].role, "CUSTOMER");
  assert.equal(custRows[0].phone, TEST_CUSTOMER.phone);
  assert.ok(custRows[0].passwordHash.startsWith("scrypt$"));

  console.log("13. Customer: duplicate phone rejected");
  const custDup = await fetch(`${custUrl}/api/customer/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: "Dup Customer",
      username: `cust_${stamp}`,
      email: `cust_${stamp}@example.com`,
      phone: TEST_CUSTOMER.phone,
      password: TEST_CUSTOMER.password,
    }),
  });
  assert.equal(custDup.status, 409, "duplicate phone -> 409");

  console.log("14. Customer: logout then login again");
  const custLogout = await fetch(`${custUrl}/api/customer/auth/logout`, {
    method: "POST",
    headers: { cookie: custCookie },
  });
  assert.equal(custLogout.status, 200);
  const clearedCookie = custLogout.headers.get("set-cookie") || "";
  assert.ok(
    /goboda_customer_session=;/.test(clearedCookie) || /Max-Age=0/i.test(clearedCookie),
    "logout clears customer cookie"
  );

  const custBadLogin = await fetch(`${custUrl}/api/customer/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      identifier: TEST_CUSTOMER.phone,
      password: "wrong-password",
    }),
  });
  assert.equal(custBadLogin.status, 401, "wrong customer password -> 401");

  const custLogin = await fetch(`${custUrl}/api/customer/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      identifier: TEST_CUSTOMER.phone,
      password: TEST_CUSTOMER.password,
    }),
  });
  const custLoginJson = await custLogin.json();
  assert.equal(custLogin.status, 200, `customer login -> 200 (got ${custLogin.status}: ${JSON.stringify(custLoginJson)})`);
  assert.equal(custLoginJson.authenticated, true);
  const custCookie2 = extractCookie(custLogin, "goboda_customer_session");
  assert.ok(custCookie2);

  const custLoginAuthed = await fetch(`${custUrl}/login`, {
    redirect: "manual",
    headers: { cookie: custCookie2 },
  });
  assert.equal(custLoginAuthed.status, 307, "authed /login redirects");
  assert.ok((custLoginAuthed.headers.get("location") || "").endsWith("/dashboard"));

  console.log("\nAll auth flow runtime checks passed.");
} finally {
  await cleanup().catch((err) => console.error("Cleanup error:", err));
  for (const child of children) {
    try {
      child.kill("SIGTERM");
    } catch {
      // ignore
    }
  }
}
