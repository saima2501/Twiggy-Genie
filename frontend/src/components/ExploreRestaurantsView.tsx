"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Clock,
  Loader2,
  MapPin,
  Search,
  Sparkles,
  Star,
  Store,
  UserCheck,
} from "lucide-react";
import { fetchRestaurants } from "@/lib/api";
import type { RestaurantSummary, UserProfile } from "@/lib/types";

interface ExploreRestaurantsViewProps {
  token: string | null;
  profile: UserProfile | null;
  onOrderWithGenie: (prompt: string) => void;
  onOpenAuthModal: () => void;
}

export function ExploreRestaurantsView({
  token,
  profile,
  onOrderWithGenie,
  onOpenAuthModal,
}: ExploreRestaurantsViewProps) {
  const [restaurants, setRestaurants] = useState<RestaurantSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCuisine, setSelectedCuisine] = useState<string>("All");
  const [openOnly, setOpenOnly] = useState(false);

  useEffect(() => {
    if (!token || !profile) {
      setRestaurants([]);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchRestaurants(token, {
      city: profile.city,
      only_open: false,
      limit: 50,
    })
      .then((res) => {
        if (!cancelled) {
          setRestaurants(res.restaurants);
          setSelectedCuisine("All");
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load restaurants");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token, profile]);

  const cuisines = useMemo(() => {
    const unique = Array.from(new Set(restaurants.map((r) => r.cuisine))).sort();
    return ["All", ...unique];
  }, [restaurants]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return restaurants
      .filter((r) => {
        if (openOnly && !r.is_open) return false;
        if (selectedCuisine !== "All" && r.cuisine !== selectedCuisine) return false;
        if (q && !r.name.toLowerCase().includes(q) && !r.cuisine.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => Number(b.is_open) - Number(a.is_open) || b.rating - a.rating);
  }, [restaurants, searchQuery, selectedCuisine, openOnly]);

  if (!profile || !token) {
    return (
      <section className="flex flex-1 flex-col items-center justify-center bg-[#faf8f5] p-6 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#fff2ea] text-[#f95738]">
          <Store className="h-7 w-7" />
        </div>
        <h2 className="text-xl font-bold text-zinc-900">Explore Restaurants</h2>
        <p className="mt-1.5 max-w-sm text-sm text-zinc-500">
          Launch a 1-click demo profile or sign in to browse open restaurants and ETAs in your city.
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
        <div className="mx-auto max-w-[880px] space-y-5">
          {/* Header */}
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#f5dac1] bg-[#fff3e8] px-2.5 py-0.5 text-[11px] font-semibold text-[#b45309]">
                <MapPin className="h-3 w-3" />
                {profile.city}
              </span>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-zinc-900">
                Explore Restaurants
              </h2>
              <p className="text-xs text-zinc-500">
                Showing structured restaurant metadata only (free-text descriptions excluded for prompt-injection defense).
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#e7e0d7] bg-white px-3 py-2 text-xs font-medium text-zinc-700 shadow-sm">
              <input
                type="checkbox"
                checked={openOnly}
                onChange={(e) => setOpenOnly(e.target.checked)}
                className="accent-[#f95738]"
              />
              Open now only
            </label>
          </div>

          {/* Search bar */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search restaurants or cuisines in ${profile.city}…`}
              className="w-full rounded-2xl border border-[#e7e0d7] bg-white py-2.5 pl-10 pr-4 text-sm text-zinc-900 shadow-sm placeholder:text-zinc-400 focus:border-[#f95738] focus:outline-none focus:ring-2 focus:ring-orange-100"
            />
          </div>

          {/* Cuisine filter pills */}
          <div className="flex flex-wrap gap-1.5">
            {cuisines.map((cuisine) => {
              const active = selectedCuisine === cuisine;
              return (
                <button
                  key={cuisine}
                  type="button"
                  onClick={() => setSelectedCuisine(cuisine)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "border-[#f95738] bg-[#fff2ea] text-[#ea580c]"
                      : "border-[#e7e0d7] bg-white text-zinc-600 hover:border-zinc-300"
                  }`}
                >
                  {cuisine}
                </button>
              );
            })}
          </div>

          {/* States */}
          {loading ? (
            <div className="flex items-center justify-center py-16 text-sm text-zinc-500">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#f95738]" />
              Loading restaurants in {profile.city}…
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
              {error}
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl border border-[#e7e0d7] bg-white p-10 text-center text-sm text-zinc-500">
              No restaurants matched your current filters.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filtered.map((rest) => {
                const etaLabel = rest.eta_range_minutes
                  ? `${rest.eta_range_minutes.min}–${rest.eta_range_minutes.max} min`
                  : "ETA on menu";
                return (
                  <div
                    key={rest.id}
                    className={`flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${
                      rest.is_open ? "border-[#e7e0d7] hover:border-orange-300" : "border-zinc-200 opacity-75"
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-bold text-zinc-900">
                            {rest.name}
                          </h3>
                          <p className="mt-0.5 text-xs text-zinc-500">
                            {rest.cuisine} • {"₹".repeat(Math.max(1, rest.price_band))}
                          </p>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">
                          <Star className="h-3 w-3 fill-emerald-600 text-emerald-600" />
                          {rest.rating.toFixed(1)}
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                        <span
                          className={`rounded-full border px-2 py-0.5 font-semibold ${
                            rest.is_open
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-zinc-200 bg-zinc-100 text-zinc-500"
                          }`}
                        >
                          {rest.is_open ? "Open now" : "Closed"}
                        </span>
                        <span className="inline-flex items-center gap-1 text-zinc-500">
                          <Clock className="h-3 w-3 text-[#f95738]" />
                          {etaLabel}
                        </span>
                        <span className="font-mono text-[10px] text-zinc-400">{rest.id}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        onOrderWithGenie(`Show me safe menu options from ${rest.name}`)
                      }
                      className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#fff2ea] px-3 py-2 text-xs font-bold text-[#ea580c] transition hover:bg-[#f95738] hover:text-white"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Order with Genie
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
