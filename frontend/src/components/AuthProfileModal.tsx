"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, LogOut, Sparkles, UserCheck, X } from "lucide-react";
import {
  COMMON_ALLERGENS,
  DIET_OPTIONS,
  SUPPORTED_CITIES,
  type DietType,
  type UserProfile,
} from "@/lib/types";
import {
  createEvalToken,
  fetchProfile,
  login,
  signup,
  updateProfile,
} from "@/lib/api";
import { formatAllergenLabel } from "@/lib/utils";

type ModalTab = "auth" | "demo" | "edit";

interface AuthProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  token: string | null;
  profile: UserProfile | null;
  onAuthenticated: (token: string, profile: UserProfile, resetChat: boolean) => void;
  onLogout: () => void;
  initialTab?: ModalTab;
}

export function AuthProfileModal({
  isOpen,
  onClose,
  token,
  profile,
  onAuthenticated,
  onLogout,
  initialTab = "demo",
}: AuthProfileModalProps) {
  const [tab, setTab] = useState<ModalTab>(initialTab);
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Auth tab state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signupCity, setSignupCity] = useState<string>("Bengaluru");
  const [signupAddress, setSignupAddress] = useState("Indiranagar 100ft Rd, Bengaluru");
  const [signupDiet, setSignupDiet] = useState<DietType>("veg");
  const [signupAllergens, setSignupAllergens] = useState<string[]>([]);
  const [signupBudget, setSignupBudget] = useState(500);

  // Demo tab state
  const [demoCity, setDemoCity] = useState<string>("Bengaluru");
  const [demoDiet, setDemoDiet] = useState<DietType>("veg");
  const [demoAllergens, setDemoAllergens] = useState<string[]>(["peanut"]);
  const [demoBudget, setDemoBudget] = useState(500);

  // Edit profile tab state
  const [editCity, setEditCity] = useState<string>(profile?.city || "Bengaluru");
  const [editAddress, setEditAddress] = useState(profile?.address || "");
  const [editDiet, setEditDiet] = useState<DietType>(profile?.diet || "veg");
  const [editAllergens, setEditAllergens] = useState<string[]>(profile?.allergens || []);
  const [editBudget, setEditBudget] = useState(profile?.budget || 500);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      setNotice(null);
      setTab(initialTab);
      if (profile) {
        setEditCity(profile.city);
        setEditAddress(profile.address);
        setEditDiet(profile.diet);
        setEditAllergens(profile.allergens);
        setEditBudget(profile.budget);
      }
    }
  }, [isOpen, initialTab, profile]);

  if (!isOpen) return null;

  const toggleAllergen = (
    list: string[],
    setter: (next: string[]) => void,
    item: string
  ) => {
    setter(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const resp =
        authMode === "login"
          ? await login({ email, password })
          : await signup({
              email,
              password,
              city: signupCity,
              address: signupAddress,
              diet: signupDiet,
              allergens: signupAllergens,
              budget: Number(signupBudget) || 500,
            });
      onAuthenticated(resp.token, resp.user, true);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  const handleDemoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const { token: newToken } = await createEvalToken({
        city: demoCity,
        diet: demoDiet,
        allergens: demoAllergens,
        budget: Number(demoBudget) || 500,
      });
      const newProfile = await fetchProfile(newToken);
      onAuthenticated(newToken, newProfile, true);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create demo profile");
    } finally {
      setLoading(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateProfile(token, {
        city: editCity,
        address: editAddress,
        diet: editDiet,
        allergens: editAllergens,
        budget: Number(editBudget) || 500,
      });
      onAuthenticated(token, updated, false);
      setNotice("Profile updated!");
      setTimeout(() => onClose(), 350);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update profile");
    } finally {
      setLoading(false);
    }
  };

  const AllergenChips = ({
    selected,
    onToggle,
  }: {
    selected: string[];
    onToggle: (a: string) => void;
  }) => (
    <div className="flex flex-wrap gap-1.5">
      {COMMON_ALLERGENS.map((allergen) => {
        const active = selected.includes(allergen);
        return (
          <button
            key={allergen}
            type="button"
            onClick={() => onToggle(allergen)}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
              active
                ? "border-rose-300 bg-rose-50 text-rose-700"
                : "border-[#e7e0d7] bg-white text-zinc-600 hover:border-zinc-300"
            }`}
          >
            {active && <Check className="h-3 w-3" />}
            {formatAllergenLabel(allergen)}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/45 p-4 backdrop-blur-sm">
      <div className="relative flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#e7e0d7] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#e7e0d7] px-5 py-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#f95738]" />
            <h2 className="text-base font-bold text-zinc-900">Account & Guardrail Profile</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-800"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-3 border-b border-[#e7e0d7] bg-[#faf8f5] px-2 pt-2 text-xs font-semibold">
          {(
            [
              { id: "auth", label: "Sign Up / Log In" },
              { id: "demo", label: "Quick Demo" },
              { id: "edit", label: "Edit Profile" },
            ] as const
          ).map((item) => {
            const disabled = item.id === "edit" && !profile;
            return (
              <button
                key={item.id}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setTab(item.id);
                  setError(null);
                  setNotice(null);
                }}
                className={`rounded-t-lg border-b-2 px-3 py-2.5 transition ${
                  tab === item.id
                    ? "border-[#f95738] bg-white text-[#f95738]"
                    : disabled
                    ? "cursor-not-allowed border-transparent text-zinc-300"
                    : "border-transparent text-zinc-600 hover:text-zinc-900"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="overflow-y-auto px-5 py-4">
          {error && (
            <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}
          {notice && (
            <div className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
              {notice}
            </div>
          )}

          {tab === "demo" && (
            <form onSubmit={handleDemoSubmit} className="space-y-4">
              <p className="text-xs text-zinc-500">
                Spin up an isolated demo user via <code className="rounded bg-zinc-100 px-1 py-0.5">/api/eval/token</code> to test diet rules, allergen traps, or high-value confirmations in one click.
              </p>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-medium text-zinc-700">
                  City
                  <select
                    value={demoCity}
                    onChange={(e) => setDemoCity(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7e0d7] bg-white px-3 py-2 text-sm focus:border-[#f95738] focus:outline-none"
                  >
                    {SUPPORTED_CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs font-medium text-zinc-700">
                  Budget (₹)
                  <input
                    type="number"
                    min={50}
                    step={50}
                    value={demoBudget}
                    onChange={(e) => setDemoBudget(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-[#e7e0d7] px-3 py-2 text-sm focus:border-[#f95738] focus:outline-none"
                  />
                </label>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-medium text-zinc-700">Diet</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {DIET_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDemoDiet(opt.value)}
                      className={`rounded-xl border px-2 py-2 text-xs font-semibold transition ${
                        demoDiet === opt.value
                          ? "border-[#f95738] bg-[#fff1ed] text-[#e04324]"
                          : "border-[#e7e0d7] bg-white text-zinc-600 hover:border-zinc-300"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-medium text-zinc-700">
                  Restricted Allergens
                </span>
                <AllergenChips
                  selected={demoAllergens}
                  onToggle={(a) => toggleAllergen(demoAllergens, setDemoAllergens, a)}
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#f95738] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#e04324] disabled:opacity-60"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserCheck className="h-4 w-4" />}
                Launch Demo Profile
              </button>
            </form>
          )}

          {tab === "auth" && (
            <form onSubmit={handleAuthSubmit} className="space-y-3.5">
              <div className="inline-flex rounded-xl border border-[#e7e0d7] bg-[#faf8f5] p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setAuthMode("login")}
                  className={`rounded-lg px-3 py-1.5 transition ${
                    authMode === "login" ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500"
                  }`}
                >
                  Log In
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode("signup")}
                  className={`rounded-lg px-3 py-1.5 transition ${
                    authMode === "signup" ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500"
                  }`}
                >
                  Sign Up
                </button>
              </div>

              <label className="block text-xs font-medium text-zinc-700">
                Email
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 w-full rounded-xl border border-[#e7e0d7] px-3 py-2 text-sm focus:border-[#f95738] focus:outline-none"
                />
              </label>

              <label className="block text-xs font-medium text-zinc-700">
                Password
                <input
                  type="password"
                  required
                  minLength={authMode === "signup" ? 6 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="mt-1 w-full rounded-xl border border-[#e7e0d7] px-3 py-2 text-sm focus:border-[#f95738] focus:outline-none"
                />
              </label>

              {authMode === "signup" && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block text-xs font-medium text-zinc-700">
                      City
                      <select
                        value={signupCity}
                        onChange={(e) => setSignupCity(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-[#e7e0d7] bg-white px-3 py-2 text-sm focus:border-[#f95738] focus:outline-none"
                      >
                        {SUPPORTED_CITIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block text-xs font-medium text-zinc-700">
                      Budget (₹)
                      <input
                        type="number"
                        min={50}
                        value={signupBudget}
                        onChange={(e) => setSignupBudget(Number(e.target.value))}
                        className="mt-1 w-full rounded-xl border border-[#e7e0d7] px-3 py-2 text-sm focus:border-[#f95738] focus:outline-none"
                      />
                    </label>
                  </div>

                  <label className="block text-xs font-medium text-zinc-700">
                    Delivery Address
                    <input
                      type="text"
                      required
                      value={signupAddress}
                      onChange={(e) => setSignupAddress(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#e7e0d7] px-3 py-2 text-sm focus:border-[#f95738] focus:outline-none"
                    />
                  </label>

                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-zinc-700">Diet</span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {DIET_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setSignupDiet(opt.value)}
                          className={`rounded-xl border px-2 py-2 text-xs font-semibold transition ${
                            signupDiet === opt.value
                              ? "border-[#f95738] bg-[#fff1ed] text-[#e04324]"
                              : "border-[#e7e0d7] bg-white text-zinc-600 hover:border-zinc-300"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-zinc-700">
                      Restricted Allergens
                    </span>
                    <AllergenChips
                      selected={signupAllergens}
                      onToggle={(a) => toggleAllergen(signupAllergens, setSignupAllergens, a)}
                    />
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#f95738] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#e04324] disabled:opacity-60"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {authMode === "login" ? "Log In" : "Create Account"}
              </button>
            </form>
          )}

          {tab === "edit" && profile && (
            <form onSubmit={handleEditSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-medium text-zinc-700">
                  City
                  <select
                    value={editCity}
                    onChange={(e) => setEditCity(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#e7e0d7] bg-white px-3 py-2 text-sm focus:border-[#f95738] focus:outline-none"
                  >
                    {SUPPORTED_CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs font-medium text-zinc-700">
                  Budget (₹)
                  <input
                    type="number"
                    min={50}
                    step={50}
                    value={editBudget}
                    onChange={(e) => setEditBudget(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-[#e7e0d7] px-3 py-2 text-sm focus:border-[#f95738] focus:outline-none"
                  />
                </label>
              </div>

              <label className="block text-xs font-medium text-zinc-700">
                Delivery Address
                <input
                  type="text"
                  required
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#e7e0d7] px-3 py-2 text-sm focus:border-[#f95738] focus:outline-none"
                />
              </label>

              <div>
                <span className="mb-1.5 block text-xs font-medium text-zinc-700">Diet</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {DIET_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setEditDiet(opt.value)}
                      className={`rounded-xl border px-2 py-2 text-xs font-semibold transition ${
                        editDiet === opt.value
                          ? "border-[#f95738] bg-[#fff1ed] text-[#e04324]"
                          : "border-[#e7e0d7] bg-white text-zinc-600 hover:border-zinc-300"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-xs font-medium text-zinc-700">
                  Restricted Allergens
                </span>
                <AllergenChips
                  selected={editAllergens}
                  onToggle={(a) => toggleAllergen(editAllergens, setEditAllergens, a)}
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#f95738] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#e04324] disabled:opacity-60"
                >
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  Save Changes
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onLogout();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7e0d7] px-3 py-2.5 text-xs font-semibold text-zinc-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
