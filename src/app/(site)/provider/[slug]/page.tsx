import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/server/db";
import { currentUser } from "@/server/auth/session";
import { money } from "@/lib/format";
import { Badge, Card, Stars, btn } from "@/components/ui";
import { FavouriteButton } from "@/components/site/favourite-button";
import { JsonLd } from "@/components/site/json-ld";
import { appUrl } from "@/server/app-url";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

async function load(slug: string) {
  return db.providerProfile.findFirst({
    where: { slug, status: "APPROVED", user: { status: "ACTIVE" } },
    include: {
      city: true, neighbourhood: true, country: { include: { currency: true } },
      categories: { include: { category: true } },
      services: { where: { active: true, deletedAt: null }, orderBy: [{ categoryId: "asc" }, { priceMinor: "asc" }], include: { subcategory: true } },
      portfolio: { where: { approved: true }, orderBy: { sortOrder: "asc" } },
      staff: { where: { active: true }, include: { workingHours: { orderBy: { startMinute: "asc" } } } },
      reviews: { where: { status: "PUBLISHED" }, orderBy: { createdAt: "desc" }, take: 20, include: { customer: { select: { name: true } } } },
      serviceAreas: { include: { city: true } },
    },
  });
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = await load((await params).slug);
  if (!p) return { title: "Not found" };
  const title = `${p.businessName} — ${p.categories.map((c) => c.category.name).join(", ")} in ${p.city?.name ?? "Ghana"}`;
  const image = p.portfolio[0]?.url ?? "/og.png";
  return {
    title, description: p.bio?.slice(0, 155), alternates: { canonical: `/provider/${p.slug}` },
    openGraph: { type: "profile", title, description: p.bio?.slice(0, 155) ?? undefined, images: [{ url: image }] },
    ...(p.isSample ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function ProviderPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await load(slug);
  if (!p) notFound();
  const user = await currentUser();
  const fav = user ? !!(await db.favourite.findUnique({ where: { customerId_providerId: { customerId: user.id, providerId: p.id } } })) : false;

  // count profile views (one per request; aggregated per day)
  const day = new Date(new Date().toISOString().slice(0, 10));
  await db.$transaction([
    db.providerProfile.update({ where: { id: p.id }, data: { profileViews: { increment: 1 } } }),
    db.providerDailyStat.upsert({ where: { providerId_day: { providerId: p.id, day } }, update: { views: { increment: 1 } }, create: { providerId: p.id, day, views: 1 } }),
  ]).catch(() => {});

  const hours = new Map<number, string[]>();
  for (const s of p.staff) for (const w of s.workingHours) hours.set(w.weekday, [...(hours.get(w.weekday) ?? []), `${hm(w.startMinute)}–${hm(w.endMinute)}`]);
  const cur = p.country.currency;

  const from = p.services.reduce((m, s) => Math.min(m, s.promoPriceMinor ?? s.priceMinor), Infinity);
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {!p.isSample && <JsonLd data={{
        "@context": "https://schema.org", "@type": "BeautySalon", name: p.businessName, description: p.bio ?? undefined,
        url: `${appUrl()}/provider/${p.slug}`, image: p.portfolio.map((m) => (m.url.startsWith("http") ? m.url : appUrl() + m.url)).slice(0, 5),
        address: { "@type": "PostalAddress", addressLocality: p.city?.name, addressRegion: p.neighbourhood?.name, addressCountry: p.country.code },
        ...(Number.isFinite(from) ? { priceRange: `From ${money(from, cur)}` } : {}),
        ...(p.ratingCount > 0 ? { aggregateRating: { "@type": "AggregateRating", ratingValue: p.ratingAvg, reviewCount: p.ratingCount } } : {}),
      }} />}
      <div className="flex flex-col gap-6 md:flex-row md:items-center">
        {p.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.avatarUrl} alt={p.displayName} className="size-24 rounded-full object-cover" />
        ) : <div className="grid size-24 place-items-center rounded-full bg-brand-soft text-3xl font-semibold text-brand">{p.displayName[0]}</div>}
        <div className="flex-1">
          <h1 className="text-2xl font-semibold tracking-tight">{p.businessName}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
            {p.isSample ? <Badge>Sample profile</Badge> : <Badge tone="ok">✓ Verified</Badge>}
            <span>{p.displayName}</span>·<span>{[p.neighbourhood?.name, p.city?.name].filter(Boolean).join(", ")}</span>
            {p.yearsExperience > 0 && <>·<span>{p.yearsExperience} yrs experience</span></>}
          </p>
          <p className="mt-2 flex items-center gap-2 text-sm">{p.ratingCount ? <><Stars value={p.ratingAvg} size="md" /><span className="tabular font-medium">{p.ratingAvg.toFixed(1)}</span><span className="text-muted">({p.ratingCount} reviews)</span></> : <span className="text-muted">No reviews yet</span>}</p>
        </div>
        <div className="flex gap-2">
          {user && <FavouriteButton providerId={p.id} saved={fav} />}
          {!p.isSample && <Link href={`/book/${p.slug}`} className={btn({ size: "lg" })}>Book now</Link>}
        </div>
      </div>

      {p.isSample && <div className="mt-6 rounded-2xl border border-white/80 bg-white/70 px-4 py-3 text-sm text-muted backdrop-blur-md">This is a sample profile showing how professionals appear on Muv. It can&apos;t be booked.</div>}
      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          {p.portfolio.length > 0 && (
            <Card title="Portfolio">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {p.portfolio.map((m) => m.mediaType === "VIDEO"
                  ? <video key={m.id} src={m.url} controls className="aspect-square w-full rounded-2xl bg-black object-cover" />
                  // eslint-disable-next-line @next/next/no-img-element
                  : <img key={m.id} src={m.url} alt={m.caption ?? `Work by ${p.businessName}`} className="aspect-square w-full rounded-2xl object-cover" loading="lazy" />)}
              </div>
            </Card>
          )}
          <Card title="Services">
            <ul className="divide-y divide-line">
              {p.services.map((s) => (
                <li key={s.id} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
                  <div className="flex-1">
                    <p className="font-medium">{s.name}</p>
                    <p className="text-xs text-muted">{s.subcategory?.name && `${s.subcategory.name} · `}{s.durationMinutes} min{s.homeServiceAvailable && " · Home service available"}</p>
                    {s.description && <p className="mt-1 text-sm text-muted">{s.description}</p>}
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right tabular">
                      {s.promoPriceMinor != null && <span className="mr-2 text-sm text-muted line-through">{money(s.priceMinor, cur)}</span>}
                      <span className="font-semibold">{money(s.promoPriceMinor ?? s.priceMinor, cur)}</span>
                    </div>
                    {!p.isSample && <Link href={`/book/${p.slug}?service=${s.id}`} className={btn({ variant: "secondary", size: "sm" })}>Book</Link>}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
          <Card title={`Reviews (${p.ratingCount})`}>
            {p.reviews.length === 0 ? <p className="text-sm text-muted">Reviews appear here after customers complete their appointments.</p> : (
              <ul className="space-y-5">
                {p.reviews.map((r) => (
                  <li key={r.id}>
                    <div className="flex items-center gap-2 text-sm"><Stars value={r.rating} /><span className="font-medium">{r.customer.name.split(" ")[0]}</span><span className="text-xs text-muted">{r.createdAt.toLocaleDateString("en-GB", { dateStyle: "medium" })}</span><Badge tone="ok">Verified booking</Badge></div>
                    {r.comment && <p className="mt-1.5 text-sm">{r.comment}</p>}
                    {r.photoUrls.length > 0 && <div className="mt-2 flex gap-2">{r.photoUrls.map((u) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="Customer photo" className="size-20 rounded-xl object-cover" loading="lazy" /></a>
                    ))}</div>}
                    {r.providerResponse && <p className="mt-2 border-l-2 border-brand-soft pl-3 text-sm text-muted"><span className="font-medium text-ink">Response: </span>{r.providerResponse}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <aside className="space-y-6">
          {p.bio && <Card title="About"><p className="whitespace-pre-line text-sm leading-relaxed">{p.bio}</p></Card>}
          <Card title="Opening hours">
            <dl className="space-y-1.5 text-sm">{[1, 2, 3, 4, 5, 6, 0].map((d) => <div key={d} className="flex justify-between gap-4"><dt className="text-muted">{DAYS[d]}</dt><dd className="tabular text-right">{hours.get(d)?.join(", ") ?? "Closed"}</dd></div>)}</dl>
            <p className="mt-3 text-xs text-muted">Times shown in {p.timezone.replace("_", " ")}.</p>
          </Card>
          <Card title="Booking details">
            <ul className="space-y-2 text-sm">
              <li>{p.offersStudio && p.offersHome ? "Studio and home appointments" : p.offersHome ? "Home appointments only" : "Studio appointments"}</li>
              {p.serviceAreas.length > 0 && <li className="text-muted">Travels to: {p.serviceAreas.map((a) => a.city.name).join(", ")}</li>}
              <li>{p.bookingMode === "APPROVAL" ? "Requests are confirmed by the professional — you only pay once accepted." : "Instant confirmation when you pay."}</li>
              <li>Free cancellation up to {p.freeCancelHours} hours before.</li>
              {p.cancellationPolicy && <li className="text-muted">{p.cancellationPolicy}</li>}
              <li className="text-muted">The exact studio address is shared after your booking is confirmed.</li>
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  );
}
