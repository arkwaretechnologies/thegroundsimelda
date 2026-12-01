"use client";

import { useEffect, useMemo, useState } from "react";
import { formatCurrency, formatDate } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { effectiveTopupStatus } from "@/lib/wallet/topup";
import { PendingTopupModal } from "@/components/dashboard/pending-topup-modal";
import { cn } from "@/lib/utils";

export type WalletTransactionRow = {
  id: string;
  type: string;
  amount_cents: number;
  reference: string | null;
  created_at: string;
};

export type WalletTopupRow = {
  id: string;
  amount_cents: number;
  status: string;
  qr_expires_at: string | null;
  created_at: string;
};

type ActivityItem =
  | { kind: "tx"; data: WalletTransactionRow }
  | { kind: "topup"; data: WalletTopupRow };

function mergeActivity(
  txs: WalletTransactionRow[],
  topups: WalletTopupRow[]
): ActivityItem[] {
  const items: ActivityItem[] = [
    ...txs.map((data) => ({ kind: "tx" as const, data })),
    ...topups.map((data) => ({ kind: "topup" as const, data })),
  ];
  items.sort(
    (a, b) =>
      new Date(b.data.created_at).getTime() -
      new Date(a.data.created_at).getTime()
  );
  return items;
}

const WALLET_ACTIVITY_PAGE_SIZE = 5;

function topupBadgeVariant(
  status: ReturnType<typeof effectiveTopupStatus>
): "warning" | "outline" | "secondary" {
  if (status === "pending") return "warning";
  if (status === "failed") return "secondary";
  return "outline";
}

export function WalletActivityList({
  transactions,
  topups,
  variant = "wallet",
}: {
  transactions: WalletTransactionRow[];
  topups: WalletTopupRow[];
  variant?: "wallet" | "history";
}) {
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [page, setPage] = useState(0);

  const items = useMemo(
    () => mergeActivity(transactions, topups),
    [transactions, topups]
  );

  const pageCount = Math.max(1, Math.ceil(items.length / WALLET_ACTIVITY_PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageItems = items.slice(
    safePage * WALLET_ACTIVITY_PAGE_SIZE,
    safePage * WALLET_ACTIVITY_PAGE_SIZE + WALLET_ACTIVITY_PAGE_SIZE
  );

  useEffect(() => {
    setPage((p) => Math.min(p, pageCount - 1));
  }, [pageCount]);

  function openPending(topupId: string) {
    setPendingId(topupId);
    setModalOpen(true);
  }

  const rowClass =
    variant === "history"
      ? "flex justify-between rounded-2xl border border-white/[0.06] bg-white/[0.03] px-4 py-3 text-sm"
      : "flex items-center justify-between gap-3 py-3 text-sm";

  return (
    <>
      <ul
        className={
          variant === "wallet" ? "mt-4 divide-y divide-border/60" : "space-y-3"
        }
      >
        {items.length === 0 && (
          <li className="py-4 text-sm text-muted-foreground">
            No transactions yet.
          </li>
        )}
        {pageItems.map((item) => {
          if (item.kind === "tx") {
            const tx = item.data;
            return (
              <li key={`tx-${tx.id}`} className={rowClass}>
                <div>
                  <p className="font-medium capitalize">{tx.type}</p>
                  <p className="text-muted-foreground">
                    {variant === "wallet" ? (
                      <>
                        {tx.reference ?? "—"} · {formatDate(tx.created_at)}
                      </>
                    ) : (
                      formatDate(tx.created_at)
                    )}
                  </p>
                </div>
                {variant === "wallet" ? (
                  <Badge variant={tx.amount_cents >= 0 ? "success" : "outline"}>
                    {tx.amount_cents >= 0 ? "+" : ""}
                    {formatCurrency(tx.amount_cents)}
                  </Badge>
                ) : (
                  <span>{formatCurrency(tx.amount_cents)}</span>
                )}
              </li>
            );
          }

          const topup = item.data;
          const status = effectiveTopupStatus(
            topup.status,
            topup.qr_expires_at,
            topup.created_at
          );
          const clickable = status === "pending";

          const inner = (
            <>
              <div>
                <p className="font-medium">Top up</p>
                <p className="text-muted-foreground">
                  {formatDate(topup.created_at)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {variant === "wallet" && (
                  <Badge variant="success">
                    +{formatCurrency(topup.amount_cents)}
                  </Badge>
                )}
                <Badge variant={topupBadgeVariant(status)} className="capitalize">
                  {status}
                </Badge>
              </div>
            </>
          );

          if (clickable) {
            return (
              <li key={`topup-${topup.id}`}>
                <button
                  type="button"
                  onClick={() => openPending(topup.id)}
                  className={cn(
                    rowClass,
                    "w-full cursor-pointer text-left transition-colors hover:bg-[rgba(212,168,69,0.06)]"
                  )}
                >
                  {inner}
                </button>
              </li>
            );
          }

          return (
            <li key={`topup-${topup.id}`} className={rowClass}>
              {inner}
            </li>
          );
        })}
      </ul>
      {items.length > WALLET_ACTIVITY_PAGE_SIZE ? (
        <div
          className={cn(
            "mt-4 flex flex-wrap items-center justify-between gap-2",
            variant === "wallet" && "border-t border-border/60 pt-3",
            variant === "history" && "border-t border-white/[0.06] pt-3"
          )}
        >
          <p className="text-xs text-muted-foreground">
            {safePage * WALLET_ACTIVITY_PAGE_SIZE + 1}–
            {Math.min(
              (safePage + 1) * WALLET_ACTIVITY_PAGE_SIZE,
              items.length
            )}{" "}
            of {items.length}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={safePage <= 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={safePage >= pageCount - 1}
              onClick={() =>
                setPage((p) => Math.min(pageCount - 1, p + 1))
              }
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}
      <PendingTopupModal
        topupId={pendingId}
        open={modalOpen}
        onOpenChange={setModalOpen}
      />
    </>
  );
}
