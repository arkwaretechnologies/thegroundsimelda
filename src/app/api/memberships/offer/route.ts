import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  BRANCH_MEMBERSHIP_SETTINGS_SELECT,
  membershipIsSlotsLimited,
  parseMembershipSlotStatus,
  resolveDisplayPerks,
  type BranchMembershipSettings,
} from "@/lib/membership/offer";
import { DEFAULT_BRANCH_ID } from "@/lib/types/database";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: settings, error: settingsError } = await supabase
    .from("branch_settings")
    .select(BRANCH_MEMBERSHIP_SETTINGS_SELECT)
    .eq("branch_id", DEFAULT_BRANCH_ID)
    .maybeSingle();

  if (settingsError) {
    return NextResponse.json({ error: settingsError.message }, { status: 500 });
  }

  const typed = settings as BranchMembershipSettings | null;

  if (!typed?.membership_offer_enabled) {
    return NextResponse.json({ enabled: false });
  }

  const planId = typed.membership_monthly_plan_id;
  if (!planId) {
    return NextResponse.json({ enabled: false, error: "Monthly plan not configured" });
  }

  const [
    { data: plan, error: planError },
    { data: priceCents, error: priceError },
    { data: slotRaw, error: slotError },
  ] = await Promise.all([
    supabase
      .from("membership_plans")
      .select("id, name, interval, open_play_fee, perks")
      .eq("id", planId)
      .maybeSingle(),
    supabase.rpc("membership_offer_price_cents", {
      p_profile_id: user.id,
      p_branch_id: DEFAULT_BRANCH_ID,
    }),
    supabase.rpc("membership_slot_status", {
      p_branch_id: DEFAULT_BRANCH_ID,
    }),
  ]);

  if (planError || !plan) {
    return NextResponse.json({ error: planError?.message ?? "Plan not found" }, { status: 404 });
  }
  if (priceError) {
    return NextResponse.json({ error: priceError.message }, { status: 500 });
  }
  if (slotError) {
    return NextResponse.json({ error: slotError.message }, { status: 500 });
  }

  const slots = parseMembershipSlotStatus(slotRaw);
  const yourPrice = typeof priceCents === "number" ? priceCents : typed.membership_renewal_cents;
  const isFirstPurchase = yourPrice === typed.membership_initial_cents;
  const planPerks = resolveDisplayPerks(typed.membership_perks, plan.perks);

  return NextResponse.json({
    enabled: true,
    plan: {
      id: plan.id,
      name: plan.name,
      interval: plan.interval,
      open_play_fee_cents: Math.round((plan.open_play_fee ?? 0) * 100),
      perks: planPerks,
    },
    price_cents: yourPrice,
    initial_cents: typed.membership_initial_cents,
    renewal_cents: typed.membership_renewal_cents,
    is_first_purchase: isFirstPurchase,
    open_play_per_day: typed.membership_open_play_per_day,
    shop_discount_percent: typed.membership_shop_discount_percent,
    slots_limited: membershipIsSlotsLimited(slots),
    accepting_new: slots?.accepting_new ?? true,
    viewer_can_purchase: slots?.viewer_can_purchase ?? true,
  });
}