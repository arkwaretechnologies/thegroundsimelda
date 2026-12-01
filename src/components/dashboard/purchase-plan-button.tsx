"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { MEMBERSHIP_LIMITED_LABEL, MEMBERSHIP_SLOTS_FULL_MESSAGE } from "@/lib/membership/offer";
import { formatCurrency, formatDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

type Plan = {
  id: string;
  name: string;
  interval: string;
  price_cents: number;
  renewal_cents?: number;
  open_play_fee_cents: number;
  perks: string[];
  price_subtitle?: string | null;
  can_purchase?: boolean;
  slots_limited?: boolean;
  /** User already has an active membership on this plan/branch. */
  is_active?: boolean;
  /** When the current period ends (ISO); shown as renew date when active. */
  renew_at?: string | null;
};

export function PurchasePlanButton({ plan }: { plan: Plan }) {
  const isActive = plan.is_active === true;
  const canPurchase = !isActive && plan.can_purchase !== false;
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function purchase() {
    if (!canPurchase) {
      toast.error(MEMBERSHIP_SLOTS_FULL_MESSAGE);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/memberships/purchase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan_id: plan.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Purchase failed");
      toast.success(`${plan.name} activated`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Purchase failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="glass flex flex-col rounded-2xl p-4">
      <Badge variant="secondary" className="w-fit capitalize">
        {plan.interval}
      </Badge>
      <h3 className="mt-2 text-base font-semibold tracking-tight">{plan.name}</h3>
      {isActive ? (
        <p className="mt-0.5 text-xl font-semibold tabular-nums text-primary">
          {formatCurrency(plan.renewal_cents ?? plan.price_cents)}
          <span className="ml-1 text-sm font-normal text-muted-foreground">
            on next renewal
          </span>
        </p>
      ) : (
        <>
          <p className="mt-0.5 text-xl font-semibold tabular-nums text-primary">
            {formatCurrency(plan.price_cents)}
            <span className="ml-1 text-sm font-normal text-muted-foreground">
              if you join today
            </span>
          </p>
          {plan.price_subtitle ? (
            <p className="mt-1 text-xs text-muted-foreground">
              {plan.price_subtitle}
            </p>
          ) : null}
        </>
      )}
      {plan.slots_limited ? (
        <p className="mt-1 text-xs text-muted-foreground">{MEMBERSHIP_LIMITED_LABEL}</p>
      ) : null}
      {!isActive && !canPurchase ? (
        <p className="mt-2 text-sm font-medium text-amber-600/90">
          {MEMBERSHIP_SLOTS_FULL_MESSAGE}
        </p>
      ) : null}
      <ul className="mt-3 flex-1 space-y-1 text-sm text-muted-foreground">
        {plan.perks.map((p) => (
          <li key={p}>• {p}</li>
        ))}
      </ul>
      {isActive && plan.renew_at ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Current period ends{" "}
          <span className="font-medium text-foreground">
            {formatDate(plan.renew_at)}
          </span>
          . Pay from wallet when you renew after that.
        </p>
      ) : null}
      <Button
        className="mt-5"
        onClick={purchase}
        disabled={loading || !canPurchase}
        variant={isActive ? "secondary" : "default"}
      >
        {loading
          ? "Purchasing…"
          : isActive
            ? "Active"
            : !canPurchase
              ? MEMBERSHIP_SLOTS_FULL_MESSAGE
              : "Buy with wallet"}
      </Button>
    </div>
  );
}