import { formatCurrency } from "@/lib/utils";

export const MEMBERSHIP_LIMITED_LABEL = "Limited slots only";
export const MEMBERSHIP_SLOTS_FULL_MESSAGE =
  "Sorry membership slots are full";

export const BRANCH_MEMBERSHIP_SETTINGS_SELECT =
  "membership_offer_enabled, membership_monthly_plan_id, membership_initial_cents, membership_renewal_cents, membership_open_play_per_day, membership_shop_discount_percent, membership_perks";

export type BranchMembershipSettings = {
  membership_offer_enabled: boolean | null;
  membership_monthly_plan_id: string | null;
  membership_initial_cents: number;
  membership_renewal_cents: number;
  membership_open_play_per_day: number | null;
  membership_shop_discount_percent: number | null;
  membership_perks: unknown;
};

export type PublicMembershipOffer =
  | { enabled: false }
  | {
      enabled: true;
      initial_cents: number;
      renewal_cents: number;
      perks: string[];
      open_play_per_day: number;
      shop_discount_percent: number;
      plan_name: string | null;
      accepting_new?: boolean;
      slots_limited?: boolean;
    };

export type MembershipPlanRow = {
  id: string;
  name: string;
  interval: string;
  open_play_fee: number | null;
  perks: unknown;
};

export type MembershipSlotStatus = {
  cap: number | null;
  active_count: number;
  slots_remaining: number | null;
  accepting_new: boolean;
  viewer_has_active: boolean;
  viewer_can_purchase: boolean;
};

export type DashboardOfferPlan = {
  id: string;
  name: string;
  interval: string;
  price_cents: number;
  renewal_cents: number;
  open_play_fee_cents: number;
  perks: string[];
  price_subtitle: string | null;
  can_purchase?: boolean;
  slots_limited?: boolean;
};

export function membershipIsSlotsLimited(
  slots: MembershipSlotStatus | null
): boolean {
  return slots != null && slots.cap != null && slots.cap > 0;
}

export function isMembershipSlotsFullError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes(MEMBERSHIP_SLOTS_FULL_MESSAGE.toLowerCase()) ||
    (lower.includes("full") && lower.includes("slot"))
  );
}

export function mapMembershipPurchaseError(message: string): string {
  if (isMembershipSlotsFullError(message)) {
    return MEMBERSHIP_SLOTS_FULL_MESSAGE;
  }
  return message;
}

export function parseMembershipSlotStatus(raw: unknown): MembershipSlotStatus | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  return {
    cap: typeof o.cap === "number" ? o.cap : o.cap == null ? null : null,
    active_count: typeof o.active_count === "number" ? o.active_count : 0,
    slots_remaining:
      typeof o.slots_remaining === "number"
        ? o.slots_remaining
        : o.slots_remaining == null
          ? null
          : null,
    accepting_new: Boolean(o.accepting_new),
    viewer_has_active: Boolean(o.viewer_has_active),
    viewer_can_purchase: Boolean(o.viewer_can_purchase),
  };
}

export function perksFromJson(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((line): line is string => typeof line === "string");
}

export function resolveDisplayPerks(
  settingsPerks: unknown,
  planPerks?: unknown
): string[] {
  const fromSettings = perksFromJson(settingsPerks);
  if (fromSettings.length > 0) return fromSettings;
  return perksFromJson(planPerks);
}

export function parsePublicOffer(
  settings: BranchMembershipSettings | null,
  plan?: Pick<MembershipPlanRow, "name"> | null
): PublicMembershipOffer {
  if (!settings?.membership_offer_enabled || !settings.membership_monthly_plan_id) {
    return { enabled: false };
  }

  return {
    enabled: true,
    initial_cents: settings.membership_initial_cents,
    renewal_cents: settings.membership_renewal_cents,
    perks: resolveDisplayPerks(settings.membership_perks, undefined),
    open_play_per_day: settings.membership_open_play_per_day ?? 1,
    shop_discount_percent: settings.membership_shop_discount_percent ?? 0,
    plan_name: plan?.name ?? null,
  };
}

export function buildDashboardOfferPlan(
  settings: BranchMembershipSettings,
  plan: MembershipPlanRow,
  priceCents: number | null,
  slots?: MembershipSlotStatus | null
): DashboardOfferPlan {
  const yourPrice =
    typeof priceCents === "number" ? priceCents : settings.membership_renewal_cents;
  const initial = settings.membership_initial_cents;
  const renewal = settings.membership_renewal_cents;

  return {
    id: plan.id,
    name: plan.name,
    interval: plan.interval,
    price_cents: yourPrice,
    renewal_cents: renewal,
    open_play_fee_cents: Math.round((plan.open_play_fee ?? 0) * 100),
    perks: resolveDisplayPerks(settings.membership_perks, plan.perks),
    price_subtitle: `First time ${formatCurrency(initial)} · then ${formatCurrency(renewal)}/mo`,
    can_purchase: slots?.viewer_can_purchase ?? true,
    slots_limited: membershipIsSlotsLimited(slots ?? null),
  };
}