import { NextResponse } from "next/server";
import { GOOGLE_COOKIE, googleEnabled, startGoogle } from "@/server/auth/google";

export async function GET(req: Request) {
  if (!googleEnabled()) return NextResponse.redirect(new URL("/login", req.url));
  const n = new URL(req.url).searchParams.get("next") ?? "";
  const next = n.startsWith("/") && !n.startsWith("//") ? n : "";
  const { url, cookie } = startGoogle(next);
  const res = NextResponse.redirect(url);
  res.cookies.set(GOOGLE_COOKIE, cookie, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 600 });
  return res;
}
