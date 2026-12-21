"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import {
  Bot,
  Loader2,
  Mic,
  MicOff,
  Send,
  Sparkles,
  User,
} from "lucide-react";
import type { ChatMessage, OrderRecord, UserProfile } from "@/lib/types";
import { getISTHour, getMealPeriod } from "@/lib/utils";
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

interface ChatPanelProps {
  profile: UserProfile | null;
  messages: ChatMessage[];
  ordersById: Record<string, OrderRecord>;
  isStreaming: boolean;
  onSendMessage: (message: string) => void;
  onCancelOrder: (orderId: string) => Promise<void>;
  onOpenAuthModal: () => void;
}

export function ChatPanel({
  profile,
  messages,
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
    <section className="flex min-h-0 flex-1 flex-col bg-[#faf8f5]">
      {/* Scrollable conversation area */}
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto max-w-3xl space-y-5">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center sm:py-16">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f95738] to-[#ea580c] text-white shadow-lg shadow-orange-500/20">
                <Sparkles className="h-7 w-7" />
              </div>
              <span className="mb-2 rounded-full border border-orange-200 bg-orange-50 px-3 py-0.5 text-xs font-semibold text-orange-700">
                {mealInfo.label} • IST
              </span>
              <h2 className="text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl">
                {mealInfo.greeting}, what are we eating?
              </h2>
              <p className="mt-2 max-w-md text-sm text-zinc-500">
                I enforce your diet, allergen firewall, and order confirmation gates directly through MCP tools—no surprises.
              </p>

              {/* Time-of-Day + Hinglish Suggestion Chips */}
              <div className="mt-7 grid w-full max-w-2xl gap-2.5 sm:grid-cols-3">
                {mealInfo.chips.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => {
                      if (!profile) {
                        onOpenAuthModal();
                        return;
                      }
                      onSendMessage(chip.prompt);
                    }}
                    className="group flex flex-col items-start rounded-2xl border border-[#e7e0d7] bg-white p-3.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-orange-300 hover:shadow-md"
                  >
                    {chip.tag && (
                      <span className="mb-1.5 rounded-full bg-[#fff1ed] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#e04324]">
                        {chip.tag}
                      </span>
                    )}
                    <span className="text-xs font-medium leading-relaxed text-zinc-800 group-hover:text-zinc-950">
                      &ldquo;{chip.label}&rdquo;
                    </span>
                  </button>
                ))}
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
      <div className="border-t border-[#e7e0d7] bg-white/95 px-4 py-3 backdrop-blur-md sm:px-6">
        <form
          onSubmit={handleSubmit}
          className="mx-auto flex max-w-3xl items-center gap-2 rounded-2xl border border-[#e7e0d7] bg-[#faf8f5] p-1.5 shadow-sm transition focus-within:border-[#f95738] focus-within:bg-white focus-within:ring-2 focus-within:ring-orange-100"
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
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#f95738] px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#e04324] disabled:cursor-not-allowed disabled:opacity-50"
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
