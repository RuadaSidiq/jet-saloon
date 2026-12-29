import type { Tx } from "../db";
import { AppError } from "../errors";
import { applyBps } from "../money";

/** Validate a coupon and compute its discount on the service subtotal. */
export async function evaluateCoupon(
  tx: Tx,
  a: { code: string; userId: string; providerId: string; countryId: string; currency: string; subtotalMinor: number; at?: Date },
) {
  const at = a.at ?? new Date();
  const c = await tx.coupon.findUnique({ where: { code: a.code.trim().toUpperCase() } });
  const invalid = () => new AppError("COUPON", "This promo code is not valid for this booking");
  if (!c || !c.active || c.startsAt > at || (c.endsAt && c.endsAt < at)) throw invalid();
  if (c.countryId && c.countryId !== a.countryId) throw invalid();
  if (c.providerId && c.providerId !== a.providerId) throw invalid();
  if (c.kind === "FIXED" && c.currency !== a.currency) throw invalid();
  if (a.subtotalMinor < c.minSubtotalMinor) throw new AppError("COUPON", "Your booking does not meet this code's minimum amount");
  // Count redemptions on bookings that are still live (cancelled/expired/rejected bookings free their use).
  const reds = await tx.couponRedemption.findMany({ where: { couponId: c.id }, select: { bookingId: true } });
  const live = reds.length
    ? await tx.booking.findMany({ where: { id: { in: reds.map((r) => r.bookingId) }, status: { notIn: ["CANCELLED", "EXPIRED", "REJECTED"] } }, select: { customerId: true } })
    : [];
  if (c.maxRedemptions != null && live.length >= c.maxRedemptions) throw new AppError("COUPON", "This promo code has been fully redeemed");
  if (live.filter((b) => b.customerId === a.userId).length >= c.perUserLimit) throw new AppError("COUPON", "You have already used this promo code");
  let discount = c.kind === "PERCENT" ? applyBps(a.subtotalMinor, c.value) : c.value;
  if (c.maxDiscountMinor != null) discount = Math.min(discount, c.maxDiscountMinor);
  discount = Math.min(discount, a.subtotalMinor);
  return { coupon: c, discountMinor: discount, fundedBy: c.providerId ? "PROVIDER" : c.fundedBy };
}
