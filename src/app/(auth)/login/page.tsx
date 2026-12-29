import Link from "next/link";
import { GoogleButton, LoginForm } from "@/components/auth/forms";
import { googleEnabled } from "@/server/auth/google";
import { Notice } from "@/components/ui";
export const metadata = { title: "Sign in" };
export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string; error?: string }> }) {
  const sp = await searchParams;
  return (<>
    <h1 className="text-xl font-semibold">Welcome back</h1>
    <p className="mb-6 mt-1 text-sm text-muted">Sign in to manage your bookings.</p>
    {sp.reset && <div className="mb-4"><Notice tone="ok">Password updated. Please sign in.</Notice></div>}
    {sp.error && <div className="mb-4"><Notice tone="bad">{sp.error.slice(0, 120)}</Notice></div>}
    {googleEnabled() && <GoogleButton next={sp.next} />}
    <LoginForm next={sp.next} />
    <p className="mt-6 text-center text-sm text-muted">New here? <Link href={`/register${sp.next ? `?next=${encodeURIComponent(sp.next)}` : ""}`} className="text-brand">Create an account</Link></p>
  </>);
}
