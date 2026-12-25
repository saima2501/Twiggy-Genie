"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  ReceiptText,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import type { Cart, OrderRecord, UserProfile } from "@/lib/types";
import {
  formatAllergenLabel,
  formatINR,
  getDietBadgeMeta,
  getOrderStatusMeta,
} from "@/lib/utils";
import { OrderTrackingCard } from "./OrderTrackingCard";

interface CartOrdersSidebarProps {
  profile: UserProfile | null;
  cart: Cart | null;
  orders: OrderRecord[];
  activeOrderId: string | null;
  isStreaming: boolean;
  onSelectOrder: (orderId: string) => void;
  onRemoveItem: (dishId: string) => Promise<void>;
  onClearCart: () => Promise<void>;
  onCancelOrder: (orderId: string) => Promise<void>;
  onConfirmOrder: () => void;
}

export function CartOrdersSidebar({
  profile,
  cart,
  orders,
  activeOrderId,
  isStreaming,
  onSelectOrder,
  onRemoveItem,
  onClearCart,
  onCancelOrder,
  onConfirmOrder,
}: CartOrdersSidebarProps) {
  const [tab, setTab] = useState<"cart" | "orders">("cart");
  const [busyDishId, setBusyDishId] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);

  const itemCount = cart ? cart.items.reduce((acc, it) => acc + it.quantity, 0) : 0;
  const activeOrdersCount = orders.filter(
    (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED"
  ).length;
  const dietMeta = profile ? getDietBadgeMeta(profile.diet) : null;

  const handleRemove = async (dishId: string) => {
    setBusyDishId(dishId);
    try {
      await onRemoveItem(dishId);
    } finally {
      setBusyDishId(null);
    }
  };

  const handleClear = async () => {
    setClearing(true);
    try {
      await onClearCart();
    } finally {
      setClearing(false);
    }
  };

  const GuardrailsActiveCard = () => (
    <div className="rounded-2xl border border-[#e7e0d7] bg-[#faf8f5] p-3.5 shadow-sm">
      <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-800">
        <ShieldCheck className="h-4 w-4 text-[#f95738]" />
        Guardrails Active
      </div>
      {profile && dietMeta ? (
        <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1.5 text-[11px] font-medium text-zinc-700">
          <span className="inline-flex items-center gap-1">
            <Check className="h-3.5 w-3.5 text-emerald-600" />
            {profile.city}
          </span>
          <span className="inline-flex items-center gap-1">
            <Check className="h-3.5 w-3.5 text-emerald-600" />
            {dietMeta.label}
          </span>
          {profile.allergens.length > 0 && (
            <span className="inline-flex items-center gap-1">
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              No {profile.allergens.map(formatAllergenLabel).join(", ")}
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Check className="h-3.5 w-3.5 text-emerald-600" />
            Max {formatINR(profile.budget)}
          </span>
        </div>
      ) : (
        <p className="mt-1.5 text-[11px] text-zinc-500">
          Sign in or launch a demo profile to activate diet, allergen, and budget shields.
        </p>
      )}
    </div>
  );

  return (
    <aside className="flex w-full shrink-0 flex-col border-t border-[#e7e0d7] bg-white lg:w-[340px] lg:border-l lg:border-t-0 xl:w-[370px]">
      {/* Tab switcher */}
      <div className="grid grid-cols-2 border-b border-[#e7e0d7] bg-[#faf8f5] p-2 text-xs font-semibold">
        <button
          type="button"
          onClick={() => setTab("cart")}
          className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 transition ${
            tab === "cart"
              ? "bg-white text-zinc-900 shadow-sm"
              : "text-zinc-500 hover:text-zinc-800"
          }`}
        >
          <ShoppingBag className="h-3.5 w-3.5 text-[#f95738]" />
          Live Cart
          {itemCount > 0 && (
            <span className="rounded-full bg-[#f95738] px-1.5 py-0.2 text-[10px] text-white">
              {itemCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setTab("orders")}
          className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 transition ${
            tab === "orders"
              ? "bg-white text-zinc-900 shadow-sm"
              : "text-zinc-500 hover:text-zinc-800"
          }`}
        >
          <ReceiptText className="h-3.5 w-3.5 text-[#f95738]" />
          Orders
          {activeOrdersCount > 0 && (
            <span className="rounded-full bg-emerald-600 px-1.5 py-0.2 text-[10px] text-white">
              {activeOrdersCount}
            </span>
          )}
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 pb-24 lg:pb-4">
        {tab === "cart" ? (
          !cart || cart.items.length === 0 ? (
            <div className="space-y-6 py-8">
              <div className="flex flex-col items-center justify-center text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#faf8f5] text-zinc-400">
                  <ShoppingBag className="h-6 w-6" />
                </div>
                <p className="text-sm font-bold text-zinc-800">Your cart is empty</p>
                <p className="mt-1 max-w-[220px] text-xs leading-relaxed text-zinc-400">
                  Tell Genie what you&apos;re craving and it will build a safe cart for you here.
                </p>
              </div>
              <GuardrailsActiveCard />
            </div>
          ) : (
            <div className="space-y-4">
              {/* Restaurant header */}
              <div className="flex items-start justify-between gap-2 rounded-xl border border-[#e7e0d7] bg-[#faf8f5] px-3 py-2.5">
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-zinc-900">
                    {cart.restaurant_name || cart.restaurant_id}
                  </div>
                  <div className="mt-0.5 inline-flex items-center gap-1 text-xs text-zinc-500">
                    <Clock className="h-3 w-3 text-[#f95738]" />
                    {cart.eta_minutes} min estimated delivery
                  </div>
                </div>
                <button
                  type="button"
                  disabled={clearing}
                  onClick={handleClear}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-zinc-500 transition hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                  title="Clear cart"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear
                </button>
              </div>

              {/* High-value warning (>₹2,000) */}
              {(cart.requires_high_value_confirm || cart.total_amount > 2000) && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div>
                    <div className="font-semibold">High-value order (&gt; ₹2,000)</div>
                    <p className="mt-0.5 text-[11px] text-amber-800">
                      Genie requires a second explicit confirmation before placing orders over ₹2,000.
                    </p>
                  </div>
                </div>
              )}

              {/* Budget warning */}
              {cart.exceeds_budget && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Exceeds your {formatINR(cart.user_budget)} budget by{" "}
                  {formatINR(cart.total_amount - cart.user_budget)}
                </div>
              )}

              {/* Items */}
              <div className="divide-y divide-[#f0ebe4] rounded-xl border border-[#e7e0d7] bg-white">
                {cart.items.map((item) => {
                  const dotColor =
                    item.veg_type === "veg"
                      ? "border-green-600 text-green-600"
                      : item.veg_type === "egg"
                      ? "border-amber-500 text-amber-500"
                      : "border-rose-600 text-rose-600";
                  return (
                    <div key={item.dish_id} className="flex items-start justify-between gap-2 p-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border ${dotColor}`}
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-current" />
                          </span>
                          <span className="truncate text-xs font-semibold text-zinc-900">
                            {item.name}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
                          <span>
                            {item.quantity} × {formatINR(item.unit_price)}
                          </span>
                          {item.jain_friendly && (
                            <span className="rounded bg-emerald-50 px-1.5 py-0.2 text-[10px] font-medium text-emerald-700">
                              Jain
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-xs font-bold text-zinc-900">
                          {formatINR(item.line_total)}
                        </span>
                        <button
                          type="button"
                          disabled={busyDishId === item.dish_id}
                          onClick={() => handleRemove(item.dish_id)}
                          aria-label={`Remove ${item.name}`}
                          className="rounded-lg p-1 text-zinc-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Totals */}
              <div className="space-y-1.5 rounded-xl border border-[#e7e0d7] bg-[#faf8f5] p-3 text-xs">
                <div className="flex justify-between text-zinc-600">
                  <span>Subtotal</span>
                  <span>{formatINR(cart.subtotal)}</span>
                </div>
                <div className="flex justify-between text-zinc-600">
                  <span>Delivery fee</span>
                  <span>
                    {cart.delivery_fee === 0 ? (
                      <span className="font-semibold text-emerald-700">FREE</span>
                    ) : (
                      formatINR(cart.delivery_fee)
                    )}
                  </span>
                </div>
                <div className="flex justify-between border-t border-[#e7e0d7] pt-2 text-sm font-bold text-zinc-900">
                  <span>Grand Total</span>
                  <span>{formatINR(cart.total_amount)}</span>
                </div>
              </div>

              {/* 1-Click Confirm & Place Order (routed through Genie's backend confirmation gate) */}
              <button
                type="button"
                disabled={isStreaming}
                onClick={onConfirmOrder}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm shadow-emerald-600/20 transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                Confirm &amp; Place Order
              </button>

              <GuardrailsActiveCard />
            </div>
          )
        ) : orders.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#faf8f5] text-zinc-400">
              <ReceiptText className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-zinc-700">No orders yet</p>
            <p className="mt-1 max-w-[220px] text-xs text-zinc-400">
              Placed orders will appear here with live status streaming.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => {
              const isSelected = order.order_id === activeOrderId;
              const statusMeta = getOrderStatusMeta(order.status);
              return (
                <div key={order.order_id} className="space-y-2">
                  {isSelected ? (
                    <OrderTrackingCard
                      order={order}
                      onCancel={onCancelOrder}
                      compact
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSelectOrder(order.order_id)}
                      className="flex w-full items-center justify-between gap-2 rounded-2xl border border-[#e7e0d7] bg-white p-3 text-left transition hover:border-orange-300 hover:bg-orange-50/40"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-zinc-900">
                          {order.restaurant_name || order.restaurant_id}
                        </div>
                        <div className="mt-0.5 text-[11px] text-zinc-500">
                          {formatINR(order.total_amount)} • #{order.order_id.slice(0, 8)}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusMeta.className}`}
                      >
                        {statusMeta.label}
                      </span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
