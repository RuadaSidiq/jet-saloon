import "server-only";
/**
 * Automatic provider payouts via Paystack Transfers (Ghana: Mobile Money and GHIPSS bank transfers).
 * Prerequisites on the Paystack dashboard: Transfers enabled, OTP for API transfers turned OFF, a funded GHS balance.
 */
import { db } from "../../db";
import { AppError } from "../../errors";
import { decrypt } from "../../crypto";
import { audit } from "../../audit";
import { httpJson } from "./gateway";
import { decidePayout } from "../payouts";

const API = "https://api.paystack.co";
const secret = () => process.env.PAYSTACK_SECRET_KEY ?? "";
const auth = () => ({ Authorization: `Bearer ${secret()}`, "Content-Type": "application/json" });
export const transfersAvailable = () => !!secret();

/** Map the network a provider typed to Paystack's Ghana mobile-money codes. */
function momoCode(institution: string) {
  const s = institution.toLowerCase();
  if (s.includes("mtn")) return "MTN";
  if (s.includes("voda") || s.includes("telecel")) return "VOD";
  if (s.includes("airtel") || s.includes("tigo") || s === "at") return "ATL";
  throw new AppError("PAYOUT_METHOD", `Unknown Mobile Money network "${institution}". Ask the provider to use MTN, Telecel or AirtelTigo.`);
}

async function bankCode(institution: string) {
  const r = await httpJson<{ data: { name: string; code: string }[] }>(`${API}/bank?currency=GHS&type=ghipss`, { headers: auth() });
  const want = institution.toLowerCase();
  const hit = r.data.find((b) => b.name.toLowerCase() === want) ?? r.data.find((b) => b.name.toLowerCase().includes(want) || want.includes(b.name.toLowerCase()));
  if (!hit) throw new AppError("PAYOUT_METHOD", `Couldn't match the bank "${institution}" — check the provider's payout method`);
  return hit.code;
}

async function recipientFor(methodId: string) {
  const m = await db.payoutMethod.findUniqueOrThrow({ where: { id: methodId } });
  if (m.gatewayRecipientCode) return m.gatewayRecipientCode;
  const body = m.type === "MOBILE_MONEY"
    ? { type: "mobile_money", name: m.accountName, account_number: decrypt(m.accountNumberEnc), bank_code: momoCode(m.institution), currency: "GHS" }
    : { type: "ghipss", name: m.accountName, account_number: decrypt(m.accountNumberEnc), bank_code: await bankCode(m.institution), currency: "GHS" };
  const r = await httpJson<{ data: { recipient_code: string } }>(`${API}/transferrecipient`, { method: "POST", headers: auth(), body: JSON.stringify(body) });
  await db.payoutMethod.update({ where: { id: m.id }, data: { gatewayRecipientCode: r.data.recipient_code } });
  return r.data.recipient_code;
}

/** Admin action: send an APPROVED payout through Paystack. Final status arrives by webhook (or immediately). */
export async function sendPayoutViaPaystack(payoutId: string, actorId: string) {
  if (!transfersAvailable()) throw new AppError("NO_GATEWAY", "Add PAYSTACK_SECRET_KEY to enable automatic payouts");
  const p = await db.payout.findUnique({ where: { id: payoutId } });
  if (!p) throw new AppError("NOT_FOUND", "Payout not found", 404);
  if (p.currency !== "GHS") throw new AppError("CURRENCY", "Automatic payouts currently support GHS only");
  const claimed = await db.payout.updateMany({ where: { id: p.id, status: "APPROVED" }, data: { status: "PROCESSING", processedById: actorId } });
  if (!claimed.count) throw new AppError("BAD_STATE", "Only approved payouts can be sent");
  try {
    const recipient = await recipientFor(p.methodId);
    const r = await httpJson<{ data: { status: string; transfer_code: string } }>(`${API}/transfer`, {
      method: "POST", headers: auth(),
      body: JSON.stringify({ source: "balance", amount: p.amountMinor, currency: "GHS", recipient, reference: p.reference.toLowerCase(), reason: `Muv payout ${p.reference}` }),
    });
    await db.payout.update({ where: { id: p.id }, data: { externalRef: r.data.transfer_code } });
    await audit({ actorId, action: "payout.sent_via_paystack", entityType: "Payout", entityId: p.id, metadata: { status: r.data.status } });
    if (r.data.status === "success") await decidePayout(p.id, actorId, "paid", r.data.transfer_code);
    if (r.data.status === "otp") throw new AppError("PAYSTACK_OTP", "Paystack asked for an OTP. Turn off OTP for transfers in the Paystack dashboard, then retry.");
    return r.data.status;
  } catch (e) {
    // put it back so it can be retried or handled manually
    await db.payout.updateMany({ where: { id: p.id, status: "PROCESSING", externalRef: null }, data: { status: "APPROVED" } });
    throw e instanceof AppError ? e : new AppError("TRANSFER_FAILED", `Paystack transfer failed: ${(e as Error).message}`);
  }
}

/** Webhook: transfer.success | transfer.failed | transfer.reversed. Idempotent via decidePayout's state checks. */
export async function settleTransferFromWebhook(reference: string, outcome: "success" | "failed", reason?: string) {
  const p = await db.payout.findFirst({ where: { reference: { equals: reference, mode: "insensitive" } } });
  if (!p || p.status !== "PROCESSING") return;
  const actor = p.processedById ?? null; // the admin who sent it; null = system
  if (outcome === "success") await decidePayout(p.id, actor, "paid", p.externalRef ?? reference);
  else await decidePayout(p.id, actor, "failed", reason ?? "Transfer failed at Paystack");
}
