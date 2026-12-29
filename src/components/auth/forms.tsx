"use client";
import Link from "next/link";
import { forgotAction, loginAction, registerAction, resetAction } from "@/app/actions/auth";
import { ActionForm, Submit } from "@/components/ui/form";
import { Field, Input, Select } from "@/components/ui";

export function LoginForm({ next }: { next?: string }) {
  return (
    <ActionForm action={loginAction} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="Email"><Input name="email" type="email" autoComplete="email" required /></Field>
      <Field label="Password"><Input name="password" type="password" autoComplete="current-password" required /></Field>
      <div className="text-right text-sm"><Link href="/forgot-password" className="text-brand">Forgot password?</Link></div>
      <Submit className="w-full" size="lg" pendingText="Signing in…">Sign in</Submit>
    </ActionForm>
  );
}

export function RegisterForm({ next, countries, refCode }: { next?: string; countries: { code: string; name: string }[]; refCode?: string }) {
  return (
    <ActionForm action={registerAction} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="Full name"><Input name="name" autoComplete="name" required minLength={2} /></Field>
      <Field label="Email"><Input name="email" type="email" autoComplete="email" required /></Field>
      <Field label="Password" hint="At least 8 characters, including a letter and a number."><Input name="password" type="password" autoComplete="new-password" required minLength={8} /></Field>
      <Field label="Country"><Select name="country" defaultValue={countries[0]?.code}>{countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</Select></Field>
      <Field label="Referral code (optional)"><Input name="ref" defaultValue={refCode} /></Field>
      <p className="text-xs text-muted">By creating an account you agree to our <Link href="/legal/terms" className="text-brand">Terms</Link> and <Link href="/legal/privacy" className="text-brand">Privacy Policy</Link>.</p>
      <Submit className="w-full" size="lg" pendingText="Creating account…">Create account</Submit>
    </ActionForm>
  );
}

export function ForgotForm() {
  return (
    <ActionForm action={forgotAction} className="space-y-4">
      <Field label="Email"><Input name="email" type="email" required /></Field>
      <Submit className="w-full" size="lg" pendingText="Sending…">Send reset link</Submit>
    </ActionForm>
  );
}

export function ResetForm({ token }: { token: string }) {
  return (
    <ActionForm action={resetAction} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <Field label="New password" hint="At least 8 characters, including a letter and a number."><Input name="password" type="password" autoComplete="new-password" required minLength={8} /></Field>
      <Submit className="w-full" size="lg">Set new password</Submit>
    </ActionForm>
  );
}

export function GoogleButton({ next }: { next?: string }) {
  return (
    <>
      <a href={`/api/auth/google/start${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="flex h-12 w-full items-center justify-center gap-3 rounded-full border border-line bg-white text-sm font-medium text-ink hover:bg-canvas">
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
        Continue with Google
      </a>
      <div className="my-5 flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" /></div>
    </>
  );
}
