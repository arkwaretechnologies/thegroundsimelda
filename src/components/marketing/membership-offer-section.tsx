"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Check } from "lucide-react";
import { useMemberGate } from "@/components/marketing/auth-modal";
import { EASE_OUT } from "@/components/motion/primitives";
import type { PublicMembershipOffer } from "@/lib/membership/offer";
import {
  MEMBERSHIP_LIMITED_LABEL,
  MEMBERSHIP_SLOTS_FULL_MESSAGE,
} from "@/lib/membership/offer";
import { createClient } from "@/lib/supabase/client";
import { formatCurrency } from "@/lib/utils";
import { Button } from "@/components/ui/button";

const rise = {
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-60px" },
};

type EnabledOffer = Extract<PublicMembershipOffer, { enabled: true }>;

export function MembershipOfferSection({
  offer,
}: {
  offer: EnabledOffer;
}) {
  const { go, checking } = useMemberGate();
  const [yourPriceCents, setYourPriceCents] = useState<number | null>(null);
  const [viewerCanPurchase, setViewerCanPurchase] = useState<boolean | null>(
    null
  );

  /** New joins blocked at cap; active members (viewer_can_purchase) may still renew. */
  const purchaseBlocked =
    offer.accepting_new === false
      ? viewerCanPurchase !== true
      : viewerCanPurchase === false;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await createClient().auth.getSession();
        if (!data.session || cancelled) return;
        const res = await fetch("/api/memberships/offer");
        if (!res.ok || cancelled) return;
        const body = await res.json();
        if (body.enabled && !cancelled) {
          if (typeof body.price_cents === "number") {
            setYourPriceCents(body.price_cents);
          }
          if (typeof body.viewer_can_purchase === "boolean") {
            setViewerCanPurchase(body.viewer_can_purchase);
          }
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const title =
    offer.plan_name != null && offer.plan_name.length > 0
      ? offer.plan_name
      : "Monthly membership";

  const showFullMessage = purchaseBlocked;

  return (
    <motion.div
      {...rise}
      transition={{ duration: 0.8, ease: EASE_OUT }}
      className="mt-12 grid gap-8 lg:grid-cols-[1fr,minmax(0,22rem)] lg:items-start"
    >
      <div className="rounded-[1.75rem] border border-[rgba(212,168,69,0.22)] bg-black/40 p-6 sm:p-8">
        <p className="font-[family-name:var(--font-cinzel)] text-xs font-medium uppercase tracking-[0.28em] text-[var(--tg-gold-light)]">
          {title}
        </p>
        <p className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
          First month {formatCurrency(offer.initial_cents)} · then{" "}
          {formatCurrency(offer.renewal_cents)}/mo
        </p>
        {yourPriceCents != null ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Your price today:{" "}
            <span className="font-medium text-[var(--tg-gold-light)]">
              {formatCurrency(yourPriceCents)}
            </span>
          </p>
        ) : null}
        <ul className="mt-6 space-y-3">
          {offer.perks.map((line) => (
            <li
              key={line}
              className="flex gap-3 text-sm leading-relaxed text-muted-foreground"
            >
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tg-gold)]" />
              <span>{line}</span>
            </li>
          ))}
        </ul>
        {offer.slots_limited && !showFullMessage ? (
          <p className="mt-4 text-sm text-muted-foreground">
            {MEMBERSHIP_LIMITED_LABEL}
          </p>
        ) : null}
        {showFullMessage ? (
          <p className="mt-4 text-sm font-medium text-amber-600/90">
            {MEMBERSHIP_SLOTS_FULL_MESSAGE}
          </p>
        ) : null}
        <p className="mt-6 text-xs text-muted-foreground">
          Up to {offer.open_play_per_day} open play session
          {offer.open_play_per_day === 1 ? "" : "s"} per Manila day
          {offer.shop_discount_percent > 0
            ? ` · ${offer.shop_discount_percent}% off shop purchases (in-venue)`
            : ""}
          .
        </p>
      </div>

      <div className="flex flex-col justify-center gap-4 lg:pt-4">
        <p className="text-sm leading-relaxed text-muted-foreground">
          Activate from your wallet in the member app. Pricing and perks stay in
          sync with the club — no surprise fees at checkout.
        </p>
        <Button
          type="button"
          size="lg"
          disabled={checking || purchaseBlocked}
          className="bg-gold w-full rounded-full text-[#15110a] shadow-[0_10px_30px_rgba(212,168,69,0.28)] hover:brightness-110 disabled:opacity-60 sm:w-auto"
          onClick={() =>
            go({
              mode: "signup",
              next: "/dashboard/membership",
              title: "Become a member",
              description:
                "Sign in or create your account to purchase membership from your wallet.",
            })
          }
        >
          {checking
            ? "Checking…"
            : purchaseBlocked
              ? MEMBERSHIP_SLOTS_FULL_MESSAGE
              : "Get membership"}{" "}
          {!checking && !purchaseBlocked ? (
            <ArrowRight className="h-4 w-4" />
          ) : null}
        </Button>
      </div>
    </motion.div>
  );
}