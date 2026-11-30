import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  CUSTOMER_COOKIE_NAME,
  readCustomerSessionToken,
} from "@/lib/customer-auth";

export default async function HomePage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(CUSTOMER_COOKIE_NAME)?.value;
  const customer = token ? await readCustomerSessionToken(token) : null;

  if (customer) {
    redirect("/dashboard");
  }

  const clientId =
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ??
    "953319135012-fhspgcdjvir6pqdv7e8rhivjsnt2fp3p.apps.googleusercontent.com";
  const redirectUri = "https://goboda.vercel.app/api/customer/auth/google/callback";
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    prompt: "select_account",
  });
  redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
}
