"use client";

import { ReceiptText, Sparkles, UserCheck, Zap } from "lucide-react";
import type { OrderRecord, UserProfile } from "@/lib/types";
import { formatOrderItemsSummary } from "@/lib/utils";
import { OrderTrackingCard } from "./OrderTrackingCard";

interface OrderHistoryViewProps {
  profile: UserProfile | null;
  orders: OrderRecord[];
  onCancelOrder: (orderId: string) => Promise<void>;
  onReorder: (prompt: string) => void;
  onStartChat: () => void;
  onOpenAuthModal: () => void;
}

export function OrderHistoryView({
  profile,
  orders,
  onCancelOrder,
  onReorder,
  onStartChat,
  onOpenAuthModal,
}: OrderHistoryViewProps) {
  if (!profile) {
    return (
      <section className="flex flex-1 flex-col items-center justify-center bg-[#faf8f5] p-6 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#fff2ea] text-[#f95738]">
          <ReceiptText className="h-7 w-7" />
        </div>
        <h2 className="text-xl font-bold text-zinc-900">Order History</h2>
        <p className="mt-1.5 max-w-sm text-sm text-zinc-500">
          Sign in or launch a demo profile to track active orders and reorder past favorites in 1 click.
        </p>
        <button
          type="button"
          onClick={onOpenAuthModal}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#f95738] to-[#ea580c] px-5 py-2.5 text-sm font-semibold text-white shadow-sm"
        >
          <UserCheck className="h-4 w-4" />
          Sign in / Demo Profile
        </button>
      </section>
    );
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col bg-[#faf8f5]">
      <div className="flex-1 overflow-y-auto px-4 py-6 pb-24 sm:px-8 lg:pb-8">
        <div className="mx-auto max-w-[780px] space-y-5">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight text-zinc-900">
              Order History
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              Live status powered by Twiggy Genie&apos;s stateless time-based order simulator (SSE stream).
            </p>
          </div>

          {orders.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-[#e7e0d7] bg-white px-6 py-14 text-center shadow-sm">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#faf8f5] text-zinc-400">
                <ReceiptText className="h-6 w-6" />
              </div>
              <p className="text-sm font-bold text-zinc-800">No orders yet</p>
              <p className="mt-1 max-w-xs text-xs text-zinc-500">
                Ask Genie for a meal to place your first guardrail-verified order.
              </p>
              <button
                type="button"
                onClick={onStartChat}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#f95738] to-[#ea580c] px-4 py-2 text-xs font-bold text-white shadow-sm"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Order with Genie
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {orders.map((order) => (
                <div key={order.order_id} className="space-y-2">
                  <OrderTrackingCard order={order} onCancel={onCancelOrder} />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        onReorder(
                          `Reorder my last order from ${
                            order.restaurant_name || order.restaurant_id
                          }: ${formatOrderItemsSummary(order.items)}`
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#fadac7] bg-[#fff5ee] px-3.5 py-2 text-xs font-bold text-[#ea580c] transition hover:bg-[#f95738] hover:text-white"
                    >
                      <Zap className="h-3.5 w-3.5 fill-current" />
                      Reorder in 1-Click
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
