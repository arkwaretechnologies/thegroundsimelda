// Server only: reads branch membership offer for marketing (no PII).
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_BRANCH_ID } from "@/lib/types/database";
import {
  BRANCH_MEMBERSHIP_SETTINGS_SELECT,
  membershipIsSlotsLimited,
  parseMembershipSlotStatus,
  parsePublicOffer,
  resolveDisplayPerks,
  type BranchMembershipSettings,
  type PublicMembershipOffer,
} from "@/lib/membership/offer";

async function getReader(): Promise<SupabaseClient> {
  try {
    return createAdminClient();
  } catch {
    return (await createClient()) as unknown as SupabaseClient;
  }
}

export async function getPublicMembershipOffer(): Promise<PublicMembershipOffer> {
  try {
    const supabase = await getReader();
    const { data: settings, error: settingsError } = await supabase
      .from("branch_settings")
      .select(BRANCH_MEMBERSHIP_SETTINGS_SELECT)
      .eq("branch_id", DEFAULT_BRANCH_ID)
      .maybeSingle();

    if (settingsError || !settings) {
      return { enabled: false };
    }

    const typed = settings as BranchMembershipSettings;
    if (!typed.membership_offer_enabled || !typed.membership_monthly_plan_id) {
      return { enabled: false };
    }

    const { data: plan } = await supabase
      .from("membership_plans")
      .select("name, perks")
      .eq("id", typed.membership_monthly_plan_id)
      .maybeSingle();

    const base = parsePublicOffer(typed, plan);
    if (!base.enabled) {
      return base;
    }

    const perks = resolveDisplayPerks(
      typed.membership_perks,
      plan?.perks
    );

    const { data: slotRaw } = await supabase.rpc("membership_slot_status", {
      p_branch_id: DEFAULT_BRANCH_ID,
    });
    const slots = parseMembershipSlotStatus(slotRaw);

    return {
      ...base,
      perks,
      plan_name: plan?.name ?? base.plan_name,
      accepting_new: slots?.accepting_new ?? true,
      slots_limited: membershipIsSlotsLimited(slots),
    };
  } catch {
    return { enabled: false };
  }
}