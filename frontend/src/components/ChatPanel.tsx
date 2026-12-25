"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import {
  Bot,
  CakeSlice,
  Clock,
  Dumbbell,
  Leaf,
  Loader2,
  MessageCircle,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Timer,
  User,
  UtensilsCrossed,
  Wallet,
  Zap,
} from "lucide-react";
import type { ChatMessage, OrderRecord, UserProfile } from "@/lib/types";
import {
  formatINR,
  formatOrderItemsSummary,
  formatRelativeTime,
  getDietBadgeMeta,
  getISTHour,
  getMealPeriod,
} from "@/lib/utils";
import { ToolCallPill } from "./ToolCallPill";
import { OrderTrackingCard } from "./OrderTrackingCard";

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

interface SpeechRecognitionEventLike {
  results: {
    [index: number]: {
      [index: number]: { transcript: string };
    };
  };
}

interface CuratedCard {
  tag: string;
  prompt: string;
  subtitle: string;
  icon: typeof Wallet;
  iconBg: string;
  tagClass: string;
}

const CURATED_PROMPT_CARDS: CuratedCard[] = [
  {
    tag: "UNDER ₹300",
    prompt: "Order something spicy under ₹300 in 30 mins",
    subtitle: "Budget-friendly spicy meals",
    icon: Wallet,
    iconBg: "bg-amber-50 text-amber-600",
    tagClass: "bg-amber-50 text-amber-700",
  },
  {
    tag: "HINGLISH",
    prompt: "Kuch teekha aur veg bhej do 300 ke andar",
    subtitle: "Natural language query",
    icon: MessageCircle,
    iconBg: "bg-orange-50 text-[#f95738]",
    tagClass: "bg-orange-50 text-[#c2410c]",
  },
  {
    tag: "JAIN SAFE",
    prompt: "Get me a light Jain lunch",
    subtitle: "Code-enforced no-root firewall",
    icon: Leaf,
    iconBg: "bg-emerald-50 text-emerald-600",
    tagClass: "bg-emerald-50 text-emerald-700",
  },
  {
    tag: "FASTEST <25 MIN",
    prompt: "Quick bites under 25 mins",
    subtitle: "Nearest restaurants, fast ETA",
    icon: Timer,
    iconBg: "bg-sky-50 text-sky-600",
    tagClass: "bg-sky-50 text-sky-700",
  },
  {
    tag: "HIGH-PROTEIN",
    prompt: "Paneer / chicken high-protein options",
    subtitle: "Nutritious, high-protein picks",
    icon: Dumbbell,
    iconBg: "bg-violet-50 text-violet-600",
    tagClass: "bg-violet-50 text-violet-700",
  },
  {
    tag: "SWEET CRAVINGS",
    prompt: "Kuch meetha under ₹150",
    subtitle: "Sweet treats & desserts within cap",
    icon: CakeSlice,
    iconBg: "bg-pink-50 text-pink-600",
    tagClass: "bg-pink-50 text-pink-700",
  },
];

interface ChatPanelProps {
  profile: UserProfile | null;
  messages: ChatMessage[];
  orders: OrderRecord[];
  ordersById: Record<string, OrderRecord>;
  isStreaming: boolean;
  onSendMessage: (message: string) => void;
  onCancelOrder: (orderId: string) => Promise<void>;
  onOpenAuthModal: () => void;
}

export function ChatPanel({
  profile,
  messages,
  orders,
  ordersById,
  isStreaming,
  onSendMessage,
  onCancelOrder,
  onOpenAuthModal,
}: ChatPanelProps) {
  const [input, setInput] = useState("");
  const [listening, setListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const mealInfo = useMemo(() => getMealPeriod(getISTHour()), []);
  const latestOrder = orders.length > 0 ? orders[0] : null;
  const dietMeta = profile ? getDietBadgeMeta(profile.diet) : null;

  useEffect(() => {
    if (typeof window !== "undefined") {
      const w = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionInstance;
        webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
      };
      setSpeechSupported(Boolean(w.SpeechRecognition || w.webkitSpeechRecognition));
    }
  }, []);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isStreaming]);

  const dispatchPrompt = (text: string) => {
    if (!profile) {
      onOpenAuthModal();
      return;
    }
    onSendMessage(text);
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    if (!profile) {
      onOpenAuthModal();
      return;
    }
    setInput("");
    onSendMessage(trimmed);
  };

  const toggleVoiceInput = () => {
    if (!speechSupported || typeof window === "undefined") return;
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return;

    const recognition = new Ctor();
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);

    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  };

  return (
    <section className="relative flex min-h-0 flex-1 flex-col bg-[#faf8f5]">
      {/* Subtle warm radial glow behind the welcome greeting */}
      {messages.length === 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_65%_55%_at_50%_0%,rgba(249,87,56,0.09),transparent)]"
        />
      )}

      {/* Scrollable conversation / welcome dashboard area */}
      <div className="relative flex-1 overflow-y-auto px-4 py-6 sm:px-8">
        <div className="mx-auto max-w-[780px] space-y-5">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center py-4 sm:py-8">
              {/* IST Meal Pill */}
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#f5dac1] bg-[#fff3e8] px-3.5 py-1 text-xs font-semibold text-[#b45309] shadow-sm">
                <Clock className="h-3.5 w-3.5" />
                {mealInfo.label} • IST
              </span>

              {/* Greeting */}
              <h2 className="mt-4 text-center text-3xl font-extrabold tracking-tight text-zinc-900 sm:text-4xl">
                {mealInfo.greeting}, what are we eating?
              </h2>
              <p className="mt-2.5 max-w-lg text-center text-sm leading-relaxed text-zinc-500">
                I enforce your diet, allergen firewall, and order confirmation gates directly through MCP tools—no surprises.
              </p>

              {/* REORDER YOUR USUAL / QUICK START SAFE ORDER Banner */}
              <div className="mt-7 w-full rounded-2xl border border-[#fadac7] bg-[#fff5ee] p-4 shadow-sm sm:px-5 sm:py-4">
                {latestOrder ? (
                  <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#b45309]">
                        Reorder Your Usual
                      </div>
                      <div className="mt-2 flex items-center gap-3.5">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#f5d5be] bg-gradient-to-br from-amber-100 to-orange-100 text-[#ea580c] shadow-inner">
                          <UtensilsCrossed className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-zinc-900">
                            {latestOrder.restaurant_name || latestOrder.restaurant_id} —{" "}
                            {formatOrderItemsSummary(latestOrder.items)}
                          </p>
                          <p className="mt-0.5 text-xs font-medium text-zinc-600">
                            {formatINR(latestOrder.total_amount)} • {latestOrder.eta_minutes} min ETA
                          </p>
                          <p className="mt-0.5 text-[11px] text-zinc-500">
                            Last ordered {formatRelativeTime(latestOrder.created_at)}
                            {dietMeta ? ` • ${dietMeta.label}` : ""}
                          </p>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        dispatchPrompt(
                          `Reorder my last order from ${
                            latestOrder.restaurant_name || latestOrder.restaurant_id
                          }: ${formatOrderItemsSummary(latestOrder.items)}`
                        )
                      }
                      className="inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#f95738] to-[#ea580c] px-4 py-2.5 text-xs font-bold text-white shadow-sm shadow-orange-500/25 transition hover:brightness-105 sm:w-auto"
                    >
                      <Zap className="h-3.5 w-3.5 fill-current" />
                      Reorder in 1-Click
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#b45309]">
                        Quick Start Safe Order
                      </div>
                      <div className="mt-2 flex items-center gap-3.5">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#f5d5be] bg-gradient-to-br from-amber-100 to-orange-100 text-[#ea580c] shadow-inner">
                          <Sparkles className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-zinc-900">
                            Let Genie pick a top-rated safe meal in {profile?.city || "your city"} under{" "}
                            {formatINR(profile?.budget ?? 500)}
                          </p>
                          <p className="mt-0.5 text-xs text-zinc-500">
                            {profile
                              ? `Filtered for ${dietMeta?.label || profile.diet}${
                                  profile.allergens.length
                                    ? ` • Zero ${profile.allergens.join(", ")}`
                                    : ""
                                }`
                              : "Launch a 1-click demo profile to personalize your safe picks"}
                          </p>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        dispatchPrompt(
                          `Pick a top-rated safe meal in ${profile?.city || "Bengaluru"} under ${
                            profile?.budget ?? 500
                          }`
                        )
                      }
                      className="inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#f95738] to-[#ea580c] px-4 py-2.5 text-xs font-bold text-white shadow-sm shadow-orange-500/25 transition hover:brightness-105 sm:w-auto"
                    >
                      <Zap className="h-3.5 w-3.5 fill-current" />
                      Try 1-Click Safe Pick
                    </button>
                  </div>
                )}
              </div>

              {/* 2×3 Curated Prompt Cards Grid */}
              <div className="mt-5 grid w-full grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {CURATED_PROMPT_CARDS.map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.tag}
                      type="button"
                      onClick={() => dispatchPrompt(card.prompt)}
                      className="group flex h-full flex-col items-start rounded-2xl border border-[#e7e0d7] bg-white p-4 text-left shadow-sm transition duration-150 hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-md"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${card.iconBg}`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${card.tagClass}`}
                        >
                          {card.tag}
                        </span>
                      </div>
                      <p className="mt-3 text-[13.5px] font-bold leading-snug text-zinc-900 group-hover:text-zinc-950">
                        &ldquo;{card.prompt}&rdquo;
                      </p>
                      <p className="mt-1.5 text-xs text-zinc-500">{card.subtitle}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === "user";
              const linkedOrder = msg.orderId ? ordersById[msg.orderId] : undefined;

              return (
                <div
                  key={msg.id}
                  className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}
                >
                  {!isUser && (
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#f95738] to-[#ea580c] text-white shadow-sm">
                      <Bot className="h-4 w-4" />
                    </div>
                  )}

                  <div
                    className={`flex max-w-[85%] flex-col gap-2 ${
                      isUser ? "items-end" : "items-start"
                    }`}
                  >
                    {/* Collapsible G1 Tool-Call Trace Pills */}
                    {!isUser && msg.toolCalls && msg.toolCalls.length > 0 && (
                      <div className="flex w-full flex-col gap-1.5">
                        {msg.toolCalls.map((tc) => (
                          <ToolCallPill key={tc.id} trace={tc} />
                        ))}
                      </div>
                    )}

                    {/* Message Bubble */}
                    {(msg.content || msg.isStreaming || msg.error) && (
                      <div
                        className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-sm ${
                          isUser
                            ? "rounded-tr-sm bg-[#18181b] text-white"
                            : msg.error
                            ? "rounded-tl-sm border border-rose-200 bg-rose-50 text-rose-700"
                            : "rounded-tl-sm border border-[#e7e0d7] bg-white text-zinc-800"
                        }`}
                      >
                        {msg.error ? (
                          <span>{msg.error}</span>
                        ) : isUser ? (
                          <div className="whitespace-pre-wrap">{msg.content}</div>
                        ) : (
                          <div className="space-y-1.5">
                            {msg.content && (
                              <ReactMarkdown
                                components={{
                                  p: ({ children }) => (
                                    <p className="leading-relaxed last:mb-0">{children}</p>
                                  ),
                                  strong: ({ children }) => (
                                    <strong className="font-semibold text-zinc-900">
                                      {children}
                                    </strong>
                                  ),
                                  ul: ({ children }) => (
                                    <ul className="list-disc space-y-1 pl-4">{children}</ul>
                                  ),
                                  ol: ({ children }) => (
                                    <ol className="list-decimal space-y-1 pl-4">{children}</ol>
                                  ),
                                  li: ({ children }) => <li className="leading-snug">{children}</li>,
                                  code: ({ children }) => (
                                    <code className="rounded bg-[#f3efe9] px-1.5 py-0.5 font-mono text-[12px] text-[#e04324]">
                                      {children}
                                    </code>
                                  ),
                                }}
                              >
                                {msg.content}
                              </ReactMarkdown>
                            )}
                            {msg.isStreaming && !msg.content && (
                              <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#f95738]" />
                                Thinking…
                              </span>
                            )}
                            {msg.isStreaming && msg.content && (
                              <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-[#f95738] align-middle" />
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* G3 Live Order Tracking Card inside chat */}
                    {!isUser && linkedOrder && (
                      <div className="w-full max-w-md">
                        <OrderTrackingCard order={linkedOrder} onCancel={onCancelOrder} />
                      </div>
                    )}

                    {/* Usage metadata */}
                    {!isUser && msg.usage && (
                      <span className="px-1 text-[10px] text-zinc-400">
                        {(msg.usage.latency_ms / 1000).toFixed(2)}s •{" "}
                        {msg.usage.prompt_tokens + msg.usage.completion_tokens} tokens
                      </span>
                    )}
                  </div>

                  {isUser && (
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#e7e0d7] bg-white text-zinc-600 shadow-sm">
                      <User className="h-4 w-4" />
                    </div>
                  )}
                </div>
              );
            })
          )}
          <div ref={scrollEndRef} />
        </div>
      </div>

      {/* Bottom Composer */}
      <div className="border-t border-[#efe9e0] bg-[#faf8f5]/95 px-4 py-3 pb-20 backdrop-blur-md sm:px-8 lg:pb-4">
        <form
          onSubmit={handleSubmit}
          className="mx-auto flex max-w-[780px] items-center gap-2 rounded-2xl border border-[#e7e0d7] bg-white p-1.5 shadow-sm transition focus-within:border-[#f95738] focus-within:ring-2 focus-within:ring-orange-100"
        >
          <button
            type="button"
            onClick={toggleVoiceInput}
            disabled={!speechSupported}
            aria-label={listening ? "Stop voice input" : "Start voice input"}
            title={
              !speechSupported
                ? "Voice input is not supported in this browser (try Chrome or Edge)"
                : listening
                ? "Listening… click to stop"
                : "Speak your order (Speech-to-Text)"
            }
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition ${
              !speechSupported
                ? "cursor-not-allowed text-zinc-300"
                : listening
                ? "animate-pulse bg-rose-500 text-white shadow-sm"
                : "text-zinc-500 hover:bg-orange-50 hover:text-[#f95738]"
            }`}
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={isStreaming}
            placeholder={
              profile
                ? "Ask Genie… e.g. 'spicy veg under 300 in 30 mins' or 'yes'"
                : "Sign in or launch a demo profile to start ordering…"
            }
            className="min-w-0 flex-1 bg-transparent px-1 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none disabled:opacity-60"
          />

          <button
            type="submit"
            disabled={isStreaming || (!input.trim() && Boolean(profile))}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#f95738] to-[#ea580c] px-5 text-sm font-semibold text-white shadow-sm shadow-orange-500/20 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isStreaming ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>
    </section>
  );
}
