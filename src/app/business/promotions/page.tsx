import { pageProvider } from "@/server/auth/guards";
import { db } from "@/server/db";
import { Act, QuickForm } from "@/components/ui/act";
import { providerCouponAction } from "@/app/actions/business";
import { money } from "@/lib/format";
import { Badge, Card, Notice, PageHeader, Table } from "@/components/ui";

export const metadata = { title: "Promo codes" };

export default async function Promotions() {
  const { provider } = await pageProvider("/business/promotions");
  const [coupons, cur] = await Promise.all([
    db.coupon.findMany({ where: { providerId: provider.id }, orderBy: { createdAt: "desc" }, include: { _count: { select: { redemptions: true } } } }),
    db.currency.findFirstOrThrow({ where: { countries: { some: { id: provider.countryId } } } }),
  ]);
  return (
    <>
      <PageHeader title="Promo codes" description="Create discount codes to share with your clients. The discount is deducted from your earnings for that booking." />
      {provider.status !== "APPROVED" && <div className="mb-6"><Notice tone="warn">Promo codes are available once your profile is approved.</Notice></div>}
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <Table head={["Code", "Discount", "Used", "Ends", "Status", ""]} empty="No promo codes yet">
          {coupons.map((c) => (
            <tr key={c.id}>
              <td className="font-mono font-semibold">{c.code}{c.description && <span className="block font-sans text-xs font-normal text-muted">{c.description}</span>}</td>
              <td>{c.kind === "PERCENT" ? `${c.value / 100}% off` : `${money(c.value, cur)} off`}</td>
              <td className="tabular">{c._count.redemptions}{c.maxRedemptions ? ` / ${c.maxRedemptions}` : ""}</td>
              <td>{c.endsAt?.toLocaleDateString("en-GB") ?? "No end"}</td>
              <td>{c.active ? <Badge tone="ok">Active</Badge> : <Badge>Paused</Badge>}</td>
              <td><Act action={providerCouponAction} fields={{ toggle: c.id }} label={c.active ? "Pause" : "Resume"} variant="ghost" /></td>
            </tr>
          ))}
        </Table>
        <Card title="New promo code">
          <QuickForm action={providerCouponAction} resetOnSuccess submit="Create code" columns={1} fields={[
            { name: "code", label: "Code", required: true, placeholder: "GLAM10", hint: "Customers enter this at checkout" },
            { name: "kind", label: "Type", type: "select", options: [["PERCENT", "Percentage off"], ["FIXED", `Fixed amount off (${cur.symbol})`]] },
            { name: "value", label: "Value", required: true, placeholder: "10", hint: "Percent (1–50) or amount" },
            { name: "maxRedemptions", label: "Total uses (optional)", type: "number" },
            { name: "endsAt", label: "Ends on (optional)", type: "date" },
            { name: "description", label: "Note (only you see this)" },
          ]} />
        </Card>
      </div>
    </>
  );
}
