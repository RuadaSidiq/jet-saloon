import type { MetadataRoute } from "next";
import { db } from "@/server/db";
import { appUrl } from "@/server/app-url";

export const dynamic = "force-dynamic";

/** Public pages, every category landing and every live (non-sample) provider profile. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = appUrl();
  const [cats, providers, cities] = await Promise.all([
    db.category.findMany({ where: { active: true }, select: { slug: true } }),
    db.providerProfile.findMany({ where: { status: "APPROVED", isSample: false, user: { status: "ACTIVE" } }, select: { slug: true, updatedAt: true } }),
    db.city.findMany({ where: { active: true, country: { active: true } }, select: { slug: true } }),
  ]);
  const now = new Date();
  return [
    { url: `${base}/`, lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: `${base}/search`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${base}/become-a-provider`, changeFrequency: "monthly", priority: 0.7 },
    { url: `${base}/help`, changeFrequency: "monthly", priority: 0.4 },
    ...["terms", "privacy", "refunds"].map((d) => ({ url: `${base}/legal/${d}`, changeFrequency: "yearly" as const, priority: 0.2 })),
    ...cats.map((c) => ({ url: `${base}/search?category=${c.slug}`, changeFrequency: "daily" as const, priority: 0.8 })),
    ...cities.map((c) => ({ url: `${base}/search?city=${c.slug}`, changeFrequency: "daily" as const, priority: 0.7 })),
    ...providers.map((p) => ({ url: `${base}/provider/${p.slug}`, lastModified: p.updatedAt, changeFrequency: "weekly" as const, priority: 0.8 })),
  ];
}
