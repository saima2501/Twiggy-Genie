"use client";

import {
  ReceiptText,
  Settings,
  ShieldCheck,
  Sparkles,
  Store,
  UserCircle2,
} from "lucide-react";
import type { NavTab, UserProfile } from "@/lib/types";

interface LeftNavRailProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  profile: UserProfile | null;
  onOpenAuthModal: () => void;
  activeOrderCount?: number;
}

const NAV_ITEMS: {
  id: NavTab;
  label: string;
  shortLabel: string;
  icon: typeof Sparkles;
}[] = [
  { id: "chat", label: "Genie Chat", shortLabel: "Genie", icon: Sparkles },
  { id: "explore", label: "Explore Restaurants", shortLabel: "Explore", icon: Store },
  { id: "orders", label: "Order History", shortLabel: "Orders", icon: ReceiptText },
  { id: "guardrails", label: "Guardrails", shortLabel: "Safety", icon: ShieldCheck },
];

export function LeftNavRail({
  activeTab,
  onSelectTab,
  profile,
  onOpenAuthModal,
  activeOrderCount = 0,
}: LeftNavRailProps) {
  const initial = profile?.email
    ? profile.email.charAt(0).toUpperCase()
    : profile?.city
    ? profile.city.charAt(0).toUpperCase()
    : null;

  return (
    <>
      {/* Desktop Vertical Rail */}
      <nav
        aria-label="Primary navigation"
        className="hidden w-[88px] shrink-0 flex-col items-center justify-between border-r border-[#e7e0d7] bg-white py-4 lg:flex"
      >
        <div className="flex w-full flex-col items-center gap-1.5 px-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`group relative flex w-full flex-col items-center gap-1.5 rounded-2xl px-1.5 py-2.5 text-center transition ${
                  isActive
                    ? "bg-[#fff2ea] text-[#ea580c] shadow-[inset_0_0_0_1px_#fbd5c0]"
                    : "text-zinc-500 hover:bg-[#faf8f5] hover:text-zinc-900"
                }`}
              >
                <div className="relative">
                  <Icon
                    className={`h-5 w-5 transition ${
                      isActive ? "text-[#f95738]" : "text-zinc-500 group-hover:text-zinc-800"
                    }`}
                  />
                  {item.id === "orders" && activeOrderCount > 0 && (
                    <span className="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-600 px-1 text-[9px] font-bold text-white">
                      {activeOrderCount}
                    </span>
                  )}
                </div>
                <span className="text-[10.5px] font-semibold leading-tight">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Bottom Profile & Settings */}
        <div className="flex flex-col items-center gap-2 border-t border-[#f0ebe4] pt-4">
          <button
            type="button"
            onClick={onOpenAuthModal}
            title={profile ? `${profile.email || "Demo Profile"} (${profile.city})` : "Sign in"}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#e7e0d7] bg-gradient-to-br from-[#fff2ea] to-[#ffe4d4] text-xs font-bold text-[#e04324] shadow-sm transition hover:border-orange-300"
          >
            {initial ? initial : <UserCircle2 className="h-5 w-5 text-[#f95738]" />}
          </button>
          <button
            type="button"
            onClick={onOpenAuthModal}
            aria-label="Profile and settings"
            title="Account & Guardrail Settings"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-[#faf8f5] hover:text-zinc-900"
          >
            <Settings className="h-4.5 w-4.5" />
          </button>
        </div>
      </nav>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-[#e7e0d7] bg-white/95 px-2 py-1.5 backdrop-blur-md lg:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[10px] font-semibold transition ${
                isActive ? "bg-[#fff2ea] text-[#ea580c]" : "text-zinc-500"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={onOpenAuthModal}
          className="flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[10px] font-semibold text-zinc-500"
        >
          <Settings className="h-4 w-4" />
          <span>Profile</span>
        </button>
      </nav>
    </>
  );
}
