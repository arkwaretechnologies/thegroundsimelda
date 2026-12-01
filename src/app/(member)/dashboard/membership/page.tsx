import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_BRANCH_ID } from "@/lib/types/database";
import { formatDate } from "@/lib/utils";
import {
  BRANCH_MEMBERSHIP_SETTINGS_SELECT,
  buildDashboardOfferPlan,
  parseMembershipSlotStatus,
  perksFromJson,
  type BranchMembershipSettings,
} from "@/lib/membership/offer";
import { PageHeader } from "@/components/shared/glass";
import { Badge } from "@/components/ui/badge";
import { PurchasePlanButton } from "@/components/dashboard/purchase-plan-button";

export const metadata = { title: "Membership" };

export default async function MembershipPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: membership } = await supabase
    .from("memberships")
    .select("ends_at, plan_id, membership_plans(name, interval)")
    .eq("profile_id", user!.id)
    .eq("status", "active")
    .gt("ends_at", new Date().toISOString())
    .order("ends_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const hasActiveMembership = Boolean(membership);

  const { data: settings } = await supabase
    .from("branch_settings")
    .select(BRANCH_MEMBERSHIP_SETTINGS_SELECT)
    .eq("branch_id", DEFAULT_BRANCH_ID)
    .maybeSingle();

  const typed = settings as BranchMembershipSettings | null;
  const offerEnabled = Boolean(typed?.membership_offer_enabled);

  let offerPlan = null;

  if (offerEnabled && typed?.membership_monthly_plan_id) {
    const [{ data: plan }, { data: priceCents }, { data: slotRaw }] =
      await Promise.all([
        supabase
          .from("membership_plans")
          .select("id, name, interval, open_play_fee, perks")
          .eq("id", typed.membership_monthly_plan_id)
          .maybeSingle(),
        supabase.rpc("membership_offer_price_cents", {
          p_profile_id: user!.id,
          p_branch_id: DEFAULT_BRANCH_ID,
        }),
        supabase.rpc("membership_slot_status", {
          p_branch_id: DEFAULT_BRANCH_ID,
        }),
      ]);

    if (plan) {
      offerPlan = {
        ...buildDashboardOfferPlan(
          typed,
          plan,
          priceCents,
          parseMembershipSlotStatus(slotRaw)
        ),
        is_active: hasActiveMembership,
        renew_at: membership?.ends_at ?? null,
      };
    }
  }

  const legacyPlans =
    !offerEnabled
      ? (
          await supabase
            .from("membership_plans")
            .select("id, name, interval, price, open_play_fee, perks")
            .eq("branch_id", DEFAULT_BRANCH_ID)
            .eq("active", true)
            .order("price")
        ).data ?? []
      : [];

  const planRaw = membership?.membership_plans;
  const plan = (
    Array.isArray(planRaw) ? planRaw[0] : planRaw
  ) as { name: string; interval: string } | null | undefined;

  return (
    <div>
      <PageHeader
        title="Membership"
        description="Activate a plan with your wallet balance."
      />

      <div className="glass mb-5 rounded-2xl p-4">
        <h2 className="text-sm font-semibold text-pv-ink">Current status</h2>
        {membership ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Badge variant="success">{plan?.name ?? "Active"}</Badge>
            <span className="text-sm text-muted-foreground">
              Valid until {formatDate(membership.ends_at)}
            </span>
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">
            No active membership. Choose a plan below.
          </p>
        )}
      </div>

      {offerEnabled && offerPlan ? (
        <div className="grid gap-3 sm:max-w-md">
          <PurchasePlanButton plan={offerPlan} />
          <p className="text-xs text-muted-foreground">
            Includes up to {typed?.membership_open_play_per_day ?? 1} open play
            session per Manila day
            {(typed?.membership_shop_discount_percent ?? 0) > 0
              ? ` · ${typed!.membership_shop_discount_percent}% off shop purchases`
              : ""}
            .
          </p>
        </div>
      ) : offerEnabled ? (
        <p className="text-sm text-muted-foreground">
          Monthly membership is not configured yet. Please check back soon.
        </p>
      ) : legacyPlans.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {legacyPlans.map((p) => (
            <PurchasePlanButton
              key={p.id}
              plan={{
                id: p.id,
                name: p.name,
                interval: p.interval,
                price_cents: Math.round((p.price ?? 0) * 100),
                open_play_fee_cents: Math.round((p.open_play_fee ?? 0) * 100),
                perks: perksFromJson(p.perks),
                is_active: membership?.plan_id === p.id,
                renew_at:
                  membership?.plan_id === p.id
                    ? (membership?.ends_at ?? null)
                    : null,
              }}
            />
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          No membership plans available.{" "}
          <Link href="/dashboard" className="text-primary underline">
            Return to dashboard
          </Link>
        </p>
      )}
    </div>
  );
}