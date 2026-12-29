import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { finishGoogle, GOOGLE_COOKIE, googleEnabled, userForGoogle } from "@/server/auth/google";
import { createSession } from "@/server/auth/session";
import { startMfaChallenge } from "@/server/auth/mfa";
import { rateLimit } from "@/server/ratelimit";
import { audit } from "@/server/audit";

export async function GET(req: Request) {
  const u = new URL(req.url);
  const fail = (reason: string) => NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(reason)}`, req.url));
  if (!googleEnabled()) return fail("Google sign-in is not available");
  if (u.searchParams.get("error")) return fail("Google sign-in was cancelled");
  const c = await cookies();
  const raw = c.get(GOOGLE_COOKIE)?.value;
  c.delete(GOOGLE_COOKIE);
  try {
    await rateLimit(`google:${req.headers.get("x-real-ip") ?? "local"}`, 30, 600);
    const profile = await finishGoogle(u.searchParams.get("code") ?? "", u.searchParams.get("state") ?? "", raw);
    const user = await userForGoogle(profile);
    if (user.status !== "ACTIVE") return fail("This account is not active. Please contact support.");
    const home = user.role === "ADMIN" ? "/admin" : user.role === "PROVIDER" ? "/business" : "/account";
    const next = profile.next || home;
    if (user.totpEnabledAt) {
      await startMfaChallenge(user.id);
      return NextResponse.redirect(new URL(`/login/verify?next=${encodeURIComponent(next)}`, req.url));
    }
    await createSession(user.id);
    if (user.role === "ADMIN") await audit({ actorId: user.id, action: "auth.login", entityType: "User", entityId: user.id, metadata: { via: "google" } });
    return NextResponse.redirect(new URL(next, req.url));
  } catch (e) {
    console.error("google sign-in", (e as Error).message);
    return fail("Google sign-in failed. Please try again.");
  }
}
