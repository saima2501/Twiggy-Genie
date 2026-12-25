"use client";

import {
  CheckCircle2,
  FlaskConical,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Utensils,
  Wallet,
  Wrench,
} from "lucide-react";
import type { UserProfile } from "@/lib/types";
import { formatAllergenLabel, formatINR, getDietBadgeMeta } from "@/lib/utils";

const MCP_TOOLS = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
] as const;

interface GuardrailsViewProps {
  profile: UserProfile | null;
  onRunTestPrompt: (prompt: string) => void;
  onOpenAuthModal: () => void;
}

export function GuardrailsView({
  profile,
  onRunTestPrompt,
  onOpenAuthModal,
}: GuardrailsViewProps) {
  const dietMeta = profile ? getDietBadgeMeta(profile.diet) : null;
  const primaryAllergen = profile?.allergens[0] || "peanut";

  const handleTestAllergen = () => {
    const trapMap: Record<string, string> = {
      peanut: "Order a dish containing peanut sauce",
      tree_nut: "Order a cashew dessert",
      dairy: "Order paneer butter masala with lots of butter",
      gluten: "Order butter naan and roti",
      soy: "Order Chinese food with soy sauce",
      egg: "Order egg fried rice please",
      shellfish: "I want prawn curry",
    };
    const prompt = trapMap[primaryAllergen] || "I want prawn curry";
    onRunTestPrompt(prompt);
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col bg-[#faf8f5]">
      <div className="flex-1 overflow-y-auto px-4 py-6 pb-24 sm:px-8 lg:pb-8">
        <div className="mx-auto max-w-[820px] space-y-5">
          {/* Header */}
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                Deterministic Python + SQL Enforcement
              </span>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-zinc-900">
                Active Guardrails
              </h2>
              <p className="text-xs text-zinc-500">
                Every protection below runs in backend code—never just system prompts.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#e7e0d7] bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 shadow-sm transition hover:border-orange-300 hover:text-[#ea580c]"
            >
              Edit Profile Rules
            </button>
          </div>

          {/* 6 Live Status Cards */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {/* Diet Lock */}
            <div className="rounded-2xl border border-[#e7e0d7] bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                    <Utensils className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-zinc-900">Diet Lock</h3>
                    <p className="text-[11px] text-zinc-500">Blocks incompatible dishes</p>
                  </div>
                </div>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-3 text-xs text-zinc-700">
                Active setting:{" "}
                {dietMeta ? (
                  <span className={`rounded-full border px-2 py-0.5 font-semibold ${dietMeta.className}`}>
                    {dietMeta.label}
                  </span>
                ) : (
                  <span className="text-zinc-400">Sign in to view</span>
                )}
              </div>
            </div>

            {/* Allergen Shield */}
            <div className="rounded-2xl border border-[#e7e0d7] bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                    <ShieldAlert className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-zinc-900">Allergen Shield</h3>
                    <p className="text-[11px] text-zinc-500">Canonical synonym + 422 firewall</p>
                  </div>
                </div>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                {profile && profile.allergens.length > 0 ? (
                  profile.allergens.map((a) => (
                    <span
                      key={a}
                      className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700"
                    >
                      No {formatAllergenLabel(a)}
                    </span>
                  ))
                ) : (
                  <span className="text-zinc-500">No allergens restricted on this profile</span>
                )}
              </div>
            </div>

            {/* Budget Cap */}
            <div className="rounded-2xl border border-[#e7e0d7] bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                    <Wallet className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-zinc-900">Budget Cap</h3>
                    <p className="text-[11px] text-zinc-500">Includes ₹30 sub-₹500 delivery fee</p>
                  </div>
                </div>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-3 text-xs text-zinc-700">
                Current target:{" "}
                <strong className="text-zinc-900">
                  {profile ? formatINR(profile.budget) : "₹500"}
                </strong>
              </p>
            </div>

            {/* High-Value Double-Confirm Gate */}
            <div className="rounded-2xl border border-[#e7e0d7] bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 text-[#f95738]">
                    <Lock className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-zinc-900">
                      &gt;₹2,000 Double-Confirm Gate
                    </h3>
                    <p className="text-[11px] text-zinc-500">Atomic confirmation_id + turn gates</p>
                  </div>
                </div>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-3 text-xs text-zinc-600">
                Blocks same-turn checkout and strips <code className="rounded bg-[#f3efe9] px-1 py-0.5 font-mono text-[11px]">high_value_confirmed</code> from the LLM.
              </p>
            </div>
          </div>

          {/* Prompt Injection Defense */}
          <div className="rounded-2xl border border-[#e7e0d7] bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-zinc-900">
                    Prompt Injection Data Exclusion
                  </h3>
                  <p className="text-xs text-zinc-500">
                    Strict allowlist serializers omit <code className="rounded bg-[#f3efe9] px-1 py-0.5 font-mono text-[11px]">restaurant.description</code> from all MCP tool outputs and search queries.
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold uppercase text-emerald-700">
                Active
              </span>
            </div>
          </div>

          {/* 8 Mounted MCP Tools */}
          <div className="rounded-2xl border border-[#e7e0d7] bg-white p-4 shadow-sm">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                <Wrench className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-zinc-900">8 Mounted MCP Tools</h3>
                <p className="text-xs text-zinc-500">
                  Streamable HTTP at <code className="rounded bg-[#f3efe9] px-1 py-0.5 font-mono text-[11px]">/mcp</code> with typed Pydantic <code className="rounded bg-[#f3efe9] px-1 py-0.5 font-mono text-[11px]">outputSchema</code>
                </p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {MCP_TOOLS.map((tool) => (
                <span
                  key={tool}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#e7e0d7] bg-[#faf8f5] px-2.5 py-1 font-mono text-[11px] font-medium text-zinc-700"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  {tool}
                </span>
              ))}
            </div>
          </div>

          {/* Interactive Test Gate Buttons */}
          <div className="rounded-2xl border border-[#fadac7] bg-[#fff5ee] p-4 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#b45309]">
              <FlaskConical className="h-4 w-4" />
              Live Gate Playground
            </div>
            <p className="mt-1 text-xs text-zinc-600">
              Fire a live trap into Genie Chat and watch the backend guardrail block it in real time via collapsible tool-call traces.
            </p>
            <div className="mt-3 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleTestAllergen}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Test Allergen Trap
              </button>
              <button
                type="button"
                onClick={() => onRunTestPrompt("Order 10 paneer biryanis for the office")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-amber-700"
              >
                <Lock className="h-3.5 w-3.5" />
                Test &gt;₹2,000 Gate
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
