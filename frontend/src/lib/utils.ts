import type { DietType, OrderStatus, SuggestionChip } from "./types";

export function formatINR(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function formatAllergenLabel(allergen: string): string {
  return allergen
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function getDietBadgeMeta(diet: DietType): {
  label: string;
  className: string;
  dotColor: string;
} {
  switch (diet) {
    case "jain":
      return {
        label: "Jain",
        className: "bg-emerald-50 text-emerald-700 border-emerald-200",
        dotColor: "bg-emerald-600",
      };
    case "veg":
      return {
        label: "Veg",
        className: "bg-green-50 text-green-700 border-green-200",
        dotColor: "bg-green-600",
      };
    case "eggetarian":
      return {
        label: "Egg",
        className: "bg-amber-50 text-amber-700 border-amber-200",
        dotColor: "bg-amber-500",
      };
    case "nonveg":
    default:
      return {
        label: "Non-Veg",
        className: "bg-rose-50 text-rose-700 border-rose-200",
        dotColor: "bg-rose-600",
      };
  }
}

export function getOrderStatusMeta(status: OrderStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case "PLACED":
      return { label: "Placed", className: "bg-sky-50 text-sky-700 border-sky-200" };
    case "ACCEPTED":
      return { label: "Accepted", className: "bg-indigo-50 text-indigo-700 border-indigo-200" };
    case "PREPARING":
      return { label: "Preparing", className: "bg-amber-50 text-amber-700 border-amber-200" };
    case "OUT_FOR_DELIVERY":
      return { label: "Out for delivery", className: "bg-orange-50 text-orange-700 border-orange-200" };
    case "DELIVERED":
      return { label: "Delivered", className: "bg-emerald-50 text-emerald-700 border-emerald-200" };
    case "CANCELLED":
    default:
      return { label: "Cancelled", className: "bg-zinc-100 text-zinc-600 border-zinc-300" };
  }
}

/** Returns current IST hour (0-23) regardless of user's browser timezone. */
export function getISTHour(date: Date = new Date()): number {
  const formatter = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    hour12: false,
  });
  const parsed = parseInt(formatter.format(date), 10);
  return Number.isNaN(parsed) ? date.getHours() : parsed % 24;
}

export function getMealPeriod(hour: number): {
  label: string;
  greeting: string;
  chips: SuggestionChip[];
} {
  let period: { label: string; greeting: string; primary: SuggestionChip };

  if (hour >= 5 && hour < 11) {
    period = {
      label: "Breakfast",
      greeting: "Good morning",
      primary: {
        label: "Quick South Indian breakfast under ₹250",
        prompt: "Get me a quick South Indian breakfast under 250",
        tag: "Breakfast",
      },
    };
  } else if (hour >= 11 && hour < 16) {
    period = {
      label: "Lunch",
      greeting: "Good afternoon",
      primary: {
        label: "Order something spicy under ₹300 in 30 mins",
        prompt: "Order something spicy under 300 that arrives in 30 minutes",
        tag: "Lunch",
      },
    };
  } else if (hour >= 16 && hour < 19) {
    period = {
      label: "Evening Snacks",
      greeting: "Craving evening snacks?",
      primary: {
        label: "Crispy snacks & chai under ₹250",
        prompt: "Get me crispy evening snacks under 250",
        tag: "Snacks",
      },
    };
  } else if (hour >= 19 && hour < 23) {
    period = {
      label: "Dinner",
      greeting: "Good evening",
      primary: {
        label: "Order something spicy under ₹300 in 30 mins",
        prompt: "Order something spicy under 300 that arrives in 30 minutes",
        tag: "Dinner",
      },
    };
  } else {
    period = {
      label: "Late Night",
      greeting: "Late-night cravings?",
      primary: {
        label: "Fast late-night comfort food under ₹350",
        prompt: "Find fast late-night comfort food open now under 350",
        tag: "Late Night",
      },
    };
  }

  return {
    label: period.label,
    greeting: period.greeting,
    chips: [
      period.primary,
      {
        label: "Kuch teekha aur veg bhej do 300 ke andar",
        prompt: "Kuch teekha aur veg bhej do 300 ke andar",
        tag: "Hinglish",
      },
      {
        label: "Get me a light Jain lunch",
        prompt: "Get me a light Jain lunch",
        tag: "Jain",
      },
    ],
  };
}

export function isToolResultBlocked(result?: Record<string, unknown>): boolean {
  if (!result) return false;
  if (result.ok === false) return true;
  if (typeof result.error === "string" && result.error.length > 0) return true;
  if (result.error && typeof result.error === "object") return true;
  return false;
}

export function speakText(text: string): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const clean = text.replace(/[*_`#>\[\]]/g, "").trim();
  if (!clean) return;
  const utterance = new SpeechSynthesisUtterance(clean);
  utterance.lang = "en-IN";
  utterance.rate = 1.02;
  window.speechSynthesis.speak(utterance);
}

export function stopSpeaking(): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
}

export function formatRelativeTime(isoDate: string): string {
  const timestamp = new Date(isoDate).getTime();
  if (Number.isNaN(timestamp)) return "recently";
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} hr${diffHr === 1 ? "" : "s"} ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays} day${diffDays === 1 ? "" : "s"} ago`;
}

export function formatOrderItemsSummary(
  items: { name: string; quantity: number }[]
): string {
  if (!items.length) return "items";
  return items
    .slice(0, 3)
    .map((it) => (it.quantity > 1 ? `${it.quantity}× ${it.name}` : it.name))
    .join(" + ");
}
