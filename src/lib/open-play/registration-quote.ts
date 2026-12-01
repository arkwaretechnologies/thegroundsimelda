export type OpenPlayRegistrationQuote = {
  fee_cents: number;
  balance_cents: number;
  used_today: number;
  included_per_day: number;
  member_offer_active: boolean;
  included_free: boolean;
  included_exhausted_today: boolean;
};

export function parseOpenPlayRegistrationQuote(
  detail: unknown,
  balanceCents: number
): OpenPlayRegistrationQuote | null {
  if (!detail || typeof detail !== "object") return null;
  const o = detail as Record<string, unknown>;
  const fee =
    typeof o.fee_cents === "number"
      ? o.fee_cents
      : typeof o.fee_cents === "string"
        ? Number.parseInt(o.fee_cents, 10)
        : NaN;
  if (!Number.isFinite(fee)) return null;

  return {
    fee_cents: fee,
    balance_cents: balanceCents,
    used_today: typeof o.used_today === "number" ? o.used_today : 0,
    included_per_day:
      typeof o.included_per_day === "number" ? o.included_per_day : 0,
    member_offer_active: Boolean(o.member_offer_active),
    included_free: Boolean(o.included_free),
    included_exhausted_today: Boolean(o.included_exhausted_today),
  };
}