import "server-only";
import { createHash } from "crypto";
import { db } from "../db";
import { randomToken } from "../crypto";
import { appUrl } from "../app-url";

/** "Continue with Google": OAuth 2.0 authorization code flow with PKCE, state and nonce. Enabled when credentials are set. */
export const googleEnabled = () => !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET;
export const GOOGLE_COOKIE = process.env.NODE_ENV === "production" ? "__Host-muv_oauth" : "muv_oauth";
const redirectUri = () => `${appUrl()}/api/auth/google/callback`;
const b64url = (b: Buffer) => b.toString("base64url");

export function startGoogle(next: string) {
  const state = randomToken(24), verifier = randomToken(48), nonce = randomToken(24);
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: redirectUri(), response_type: "code", scope: "openid email profile",
    state, nonce, code_challenge: challenge, code_challenge_method: "S256", prompt: "select_account",
  }).toString();
  return { url: url.toString(), cookie: JSON.stringify({ state, verifier, nonce, next }) };
}

/** Exchange the code, have Google validate the ID token, then return the verified profile. */
export async function finishGoogle(code: string, state: string, cookie: string | undefined) {
  if (!cookie) throw new Error("Sign-in session expired");
  const saved = JSON.parse(cookie) as { state: string; verifier: string; nonce: string; next: string };
  if (!state || state !== saved.state) throw new Error("State mismatch");
  const tok = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, redirect_uri: redirectUri(), grant_type: "authorization_code", code_verifier: saved.verifier }),
  }).then((r) => r.json() as Promise<{ id_token?: string; error?: string }>);
  if (!tok.id_token) throw new Error(`Token exchange failed: ${tok.error ?? "unknown"}`);
  const info = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tok.id_token)}`).then((r) => r.json() as Promise<Record<string, string>>);
  if (info.aud !== process.env.GOOGLE_CLIENT_ID) throw new Error("Token audience mismatch");
  if (!["accounts.google.com", "https://accounts.google.com"].includes(info.iss)) throw new Error("Bad issuer");
  if (info.nonce !== saved.nonce) throw new Error("Nonce mismatch");
  if (info.email_verified !== "true" || !info.email) throw new Error("Google email not verified");
  if (Number(info.exp) * 1000 < Date.now()) throw new Error("Token expired");
  return { email: info.email.toLowerCase(), name: info.name || info.email.split("@")[0], picture: info.picture, next: saved.next };
}

/** Find the account for a Google-verified email, or create a customer account. */
export async function userForGoogle(p: { email: string; name: string; picture?: string }) {
  const existing = await db.user.findUnique({ where: { email: p.email } });
  if (existing) {
    if (!existing.emailVerifiedAt) await db.user.update({ where: { id: existing.id }, data: { emailVerifiedAt: new Date() } });
    return existing;
  }
  return db.user.create({
    data: { email: p.email, name: p.name.slice(0, 80), passwordHash: "!google-sign-in", emailVerifiedAt: new Date(), referralCode: randomToken(6).replace(/[^A-Za-z0-9]/g, "").slice(0, 8).toUpperCase().padEnd(8, "G") },
  });
}
