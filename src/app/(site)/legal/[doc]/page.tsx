import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSetting } from "@/server/modules/settings";
import { LAST_UPDATED } from "@/server/legal/defaults";

const DOCS = { terms: ["Terms of Service", "legal.terms"], privacy: ["Privacy Policy", "legal.privacy"], refunds: ["Refund Policy", "legal.refundPolicy"] } as const;

export async function generateMetadata({ params }: { params: Promise<{ doc: string }> }): Promise<Metadata> {
  const d = DOCS[(await params).doc as keyof typeof DOCS];
  return { title: d?.[0] ?? "Not found" };
}

/** Renders plain text with "## " headings and "- " bullets — no raw HTML is ever interpreted. */
function Body({ text }: { text: string }) {
  const blocks: React.ReactNode[] = [];
  let list: string[] = [];
  const flush = () => { if (list.length) { blocks.push(<ul key={blocks.length} className="my-3 list-disc space-y-1.5 pl-5">{list.map((l, i) => <li key={i}>{l}</li>)}</ul>); list = []; } };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("- ")) { list.push(line.slice(2)); continue; }
    flush();
    if (!line) continue;
    if (line.startsWith("## ")) blocks.push(<h2 key={blocks.length} className="mt-8 text-lg font-semibold text-ink">{line.slice(3)}</h2>);
    else blocks.push(<p key={blocks.length} className="my-3">{line}</p>);
  }
  flush();
  return <>{blocks}</>;
}

export default async function Legal({ params }: { params: Promise<{ doc: string }> }) {
  const d = DOCS[(await params).doc as keyof typeof DOCS];
  if (!d) notFound();
  const body = await getSetting(d[1]);
  return (
    <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">{d[0]}</h1>
      <p className="mt-2 text-sm text-muted">Last updated {LAST_UPDATED}</p>
      <div className="glass mt-8 rounded-3xl p-6 text-[15px] leading-relaxed text-ink/90 sm:p-10"><Body text={body} /></div>
    </article>
  );
}
