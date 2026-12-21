"use client";

import {
  MapPin,
  ShieldAlert,
  Sparkles,
  UserCircle2,
  Volume2,
  VolumeX,
  Wallet,
} from "lucide-react";
import type { UserProfile } from "@/lib/types";
import { formatAllergenLabel, formatINR, getDietBadgeMeta } from "@/lib/utils";

interface TopBarProps {
  profile: UserProfile | null;
  ttsEnabled: boolean;
  onToggleTts: () => void;
  onOpenAuthModal: () => void;
}

export function TopBar({
  profile,
  ttsEnabled,
  onToggleTts,
  onOpenAuthModal,
}: TopBarProps) {
  const dietMeta = profile ? getDietBadgeMeta(profile.diet) : null;

  return (
    <header className="sticky top-0 z-30 border-b border-[#e7e0d7] bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-6">
        {/* Brand */}
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#f95738] to-[#ea580c] text-white shadow-sm shadow-orange-500/25">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-lg font-bold tracking-tight text-zinc-900">
                Twiggy Genie
              </h1>
              <span className="hidden rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-orange-700 sm:inline-flex">
                Powered by MCP
              </span>
            </div>
            <p className="hidden text-xs text-zinc-500 sm:block">
              Guardrail-first AI food ordering copilot
            </p>
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Active Profile Pill */}
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="group flex max-w-[65vw] items-center gap-2 rounded-full border border-[#e7e0d7] bg-[#faf8f5] px-3 py-1.5 text-left text-xs transition hover:border-orange-300 hover:bg-orange-50/60 sm:max-w-none"
            title="Click to switch account, launch a demo profile, or edit preferences"
          >
            {profile && dietMeta ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 font-semibold text-zinc-800">
                  <MapPin className="h-3.5 w-3.5 text-[#f95738]" />
                  {profile.city}
                </span>
                <span className="text-zinc-300">•</span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium ${dietMeta.className}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${dietMeta.dotColor}`} />
                  {dietMeta.label}
                </span>
                {profile.allergens.length > 0 && (
                  <span className="hidden items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 font-medium text-rose-700 md:inline-flex">
                    <ShieldAlert className="h-3 w-3" />
                    No {profile.allergens.map(formatAllergenLabel).join(", ")}
                  </span>
                )}
                <span className="hidden items-center gap-1 font-medium text-zinc-700 sm:inline-flex">
                  <Wallet className="h-3.5 w-3.5 text-zinc-500" />
                  {formatINR(profile.budget)}
                </span>
              </div>
            ) : (
              <span className="inline-flex items-center gap-1.5 font-medium text-zinc-700">
                <UserCircle2 className="h-4 w-4 text-[#f95738]" />
                Sign in / Demo Profile
              </span>
            )}
          </button>

          {/* Voice TTS Toggle */}
          <button
            type="button"
            onClick={onToggleTts}
            aria-label={ttsEnabled ? "Disable voice responses" : "Enable voice responses"}
            title={
              ttsEnabled
                ? "Voice responses ON (click to mute)"
                : "Voice responses OFF (click to read Genie replies aloud)"
            }
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition ${
              ttsEnabled
                ? "border-orange-300 bg-orange-50 text-[#f95738] shadow-sm"
                : "border-[#e7e0d7] bg-white text-zinc-500 hover:border-zinc-300 hover:text-zinc-800"
            }`}
          >
            {ttsEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
