import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "../src/server/db";
import { createBooking, rewardReferrer } from "../src/server/modules/bookings";
import { initiatePayment } from "../src/server/modules/payments/service";
import { searchProviders, haversineKm } from "../src/server/modules/search";
import { releaseSettlements } from "../src/server/modules/settlement";
import { decidePayout, requestPayout } from "../src/server/modules/payouts";
import { addPayoutMethod } from "../src/server/modules/providers";
import { providerBalances } from "../src/server/modules/ledger";
import { sendPhoneCode, verifyPhoneCode } from "../src/server/modules/accounts";
import { sha256 } from "../src/server/crypto";
import { ledgerIsBalanced, makeProvider, makeUser, payViaWebhook, slotAt, uid } from "./helpers";

afterEach(() => { vi.unstubAllGlobals(); delete process.env.PAYSTACK_SECRET_KEY; });

describe("near-me search", () => {
  it("computes distances and sorts nearest first", async () => {
    expect(Math.round(haversineKm(5.6037, -0.187, 6.6885, -1.6244))).toBe(200); // Accra → Kumasi ≈ 200 km
    const { provider } = await makeProvider();
    await db.providerProfile.update({ where: { id: provider.id }, data: { latitude: 5.60, longitude: -0.18 } });
    const res = await searchProviders({ lat: 5.6, lng: -0.18 });
    expect(res.results[0].distanceKm).not.toBeNull();
    const ds = res.results.map((r) => r.distanceKm ?? 1e9);
    expect([...ds].sort((a, b) => a - b)).toEqual(ds);
  });
});

describe("provider promo codes", () => {
  it("a provider-funded discount comes out of the provider's earnings, not the platform's", async () => {
    const { provider, service } = await makeProvider({ price: 20000 });
    const code = `PRO${uid()}`.toUpperCase().slice(0, 20);
    await db.coupon.create({ data: { code, kind: "PERCENT", value: 1000, providerId: provider.id, fundedBy: "PROVIDER", startsAt: new Date(Date.now() - 1000) } });
    const c = await makeUser();
    const b = await createBooking({ customerId: c.id, providerId: provider.id, serviceIds: [service.id], startsAt: slotAt(12, 2), locationType: "STUDIO", couponCode: code, idempotencyKey: uid() });
    expect(b.discountMinor).toBe(2000);
    expect(b.totalMinor).toBe(18000);
    expect(b.commissionMinor).toBe(3000); // commission still on the full service price
    expect(b.providerNetMinor).toBe(15000); // 20000 − 3000 − 2000
    const { reference } = await initiatePayment(b.reference, c.id);
    await payViaWebhook(reference);
    expect(await ledgerIsBalanced()).toBe(true);
  });
});

describe("referral rewards", () => {
  it("rewards the referrer once, on the referee's first completed booking", async () => {
    const referrer = await makeUser();
    const friend = await makeUser("CUSTOMER", { referredById: referrer.id });
    const { provider, service } = await makeProvider();
    const b = await createBooking({ customerId: friend.id, providerId: provider.id, serviceIds: [service.id], startsAt: slotAt(15, 2), locationType: "STUDIO", idempotencyKey: uid() });
    await db.booking.update({ where: { id: b.id }, data: { status: "COMPLETED" } });
    await db.$transaction((tx) => rewardReferrer(tx, friend.id, provider.countryId));
    await db.$transaction((tx) => rewardReferrer(tx, friend.id, provider.countryId)); // idempotent
    const coupons = await db.coupon.findMany({ where: { description: `referral-reward:${friend.id}` } });
    expect(coupons).toHaveLength(1);
    expect(coupons[0].maxRedemptions).toBe(1);
    expect(await db.notification.count({ where: { userId: referrer.id, title: "You earned a reward" } })).toBe(1);
  });
});

describe("automatic payouts via Paystack (simulated API)", () => {
  it("sends an approved payout, then settles it from the transfer.success webhook", async () => {
    const calls: string[] = [];
    const { sendPayoutViaPaystack, settleTransferFromWebhook } = await import("../src/server/modules/payments/transfers");

    const { provider, service } = await makeProvider({ price: 20000 });
    const c = await makeUser();
    const b = await createBooking({ customerId: c.id, providerId: provider.id, serviceIds: [service.id], startsAt: slotAt(16, 2), locationType: "STUDIO", idempotencyKey: uid() });
    const { reference } = await initiatePayment(b.reference, c.id); // dev gateway (no Paystack key yet)
    await payViaWebhook(reference);
    await db.booking.update({ where: { id: b.id }, data: { status: "COMPLETED", completedAt: new Date(Date.now() - 72 * 3600_000) } });
    await releaseSettlements();
    process.env.PAYSTACK_SECRET_KEY = "sk_test_simulated";
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      calls.push(String(url));
      const body = String(url).includes("/transferrecipient") ? { status: true, data: { recipient_code: "RCP_test123" } }
        : String(url).endsWith("/transfer") ? { status: true, data: { status: "pending", transfer_code: "TRF_test456" } } : {};
      return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    }));

    const admin = await makeUser("ADMIN");
    const m = await addPayoutMethod(provider.id, { type: "MOBILE_MONEY", institution: "MTN", accountName: "Test Holder", accountNumber: "0241234567" });
    const po = await requestPayout(provider.id, { amountMinor: 17000, currency: "GHS", methodId: m.id });
    await decidePayout(po.id, admin.id, "approve");
    expect(await sendPayoutViaPaystack(po.id, admin.id)).toBe("pending");
    expect(calls.some((u) => u.includes("/transferrecipient")) && calls.some((u) => u.endsWith("/transfer"))).toBe(true);
    expect((await db.payout.findUniqueOrThrow({ where: { id: po.id } })).status).toBe("PROCESSING");
    expect((await db.payoutMethod.findUniqueOrThrow({ where: { id: m.id } })).gatewayRecipientCode).toBe("RCP_test123");

    await settleTransferFromWebhook(po.reference.toLowerCase(), "success");
    await settleTransferFromWebhook(po.reference.toLowerCase(), "success"); // duplicate webhook is a no-op
    const after = await db.payout.findUniqueOrThrow({ where: { id: po.id } });
    expect(after.status).toBe("PAID");
    expect(after.externalRef).toBe("TRF_test456");
    expect((await providerBalances(provider.id)).GHS).toEqual({ pending: 0, available: 0, reserved: 0 });
    expect(await ledgerIsBalanced()).toBe(true);
  });
});

describe("phone verification", () => {
  it("verifies with the right code and rejects wrong or reused codes", async () => {
    const u = await makeUser("CUSTOMER", { phone: "+233241234567" });
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    await sendPhoneCode(u.id);
    const sms = String(log.mock.calls.find((c) => String(c[0]).includes("[sms:dev]"))?.[0] ?? "");
    log.mockRestore();
    const code = sms.match(/code is (\d{6})/)![1];
    expect(await db.verificationToken.findUnique({ where: { tokenHash: sha256(code) } })).toBeNull(); // bound to the user, not the bare code
    await expect(verifyPhoneCode(u.id, code === "000000" ? "111111" : "000000")).rejects.toThrow(/incorrect/);
    await verifyPhoneCode(u.id, code);
    expect((await db.user.findUniqueOrThrow({ where: { id: u.id } })).phoneVerifiedAt).not.toBeNull();
    await expect(verifyPhoneCode(u.id, code)).rejects.toThrow(/incorrect|expired/);
  });
});

describe("promo code limits", () => {
  it("enforces per-customer and total limits, and frees a use when the booking is cancelled", async () => {
    const { provider, service } = await makeProvider({ price: 20000 });
    const code = `LIM${uid()}`.toUpperCase().slice(0, 20);
    await db.coupon.create({ data: { code, kind: "PERCENT", value: 1000, maxRedemptions: 1, perUserLimit: 1, startsAt: new Date(Date.now() - 1000) } });
    const [a, b2] = await Promise.all([makeUser(), makeUser()]);
    const first = await createBooking({ customerId: a.id, providerId: provider.id, serviceIds: [service.id], startsAt: slotAt(9, 3), locationType: "STUDIO", couponCode: code, idempotencyKey: uid() });
    await expect(createBooking({ customerId: b2.id, providerId: provider.id, serviceIds: [service.id], startsAt: slotAt(11, 3), locationType: "STUDIO", couponCode: code, idempotencyKey: uid() })).rejects.toThrow(/fully redeemed/);
    await db.booking.update({ where: { id: first.id }, data: { status: "CANCELLED" } });
    const again = await createBooking({ customerId: b2.id, providerId: provider.id, serviceIds: [service.id], startsAt: slotAt(11, 3), locationType: "STUDIO", couponCode: code, idempotencyKey: uid() });
    expect(again.discountMinor).toBe(2000);
  });
});
