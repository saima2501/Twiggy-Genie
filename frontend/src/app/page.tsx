"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AuthProfileModal } from "@/components/AuthProfileModal";
import { CartOrdersSidebar } from "@/components/CartOrdersSidebar";
import { ChatPanel } from "@/components/ChatPanel";
import { ExploreRestaurantsView } from "@/components/ExploreRestaurantsView";
import { GuardrailsView } from "@/components/GuardrailsView";
import { LeftNavRail } from "@/components/LeftNavRail";
import { OrderHistoryView } from "@/components/OrderHistoryView";
import { TopBar } from "@/components/TopBar";
import {
  cancelOrder,
  clearCart,
  fetchCart,
  fetchOrders,
  fetchProfile,
  removeCartItem,
  streamChatTurn,
  streamOrderStatus,
} from "@/lib/api";
import type {
  Cart,
  ChatMessage,
  NavTab,
  OrderRecord,
  ToolCallTrace,
  UserProfile,
} from "@/lib/types";
import { isToolResultBlocked, speakText, stopSpeaking } from "@/lib/utils";

const TOKEN_STORAGE_KEY = "twiggy_genie_token";

function makeId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function HomePage() {
  const [token, setToken] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [cart, setCart] = useState<Cart | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>("chat");
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<"auth" | "demo" | "edit">("demo");

  const chatAbortRef = useRef<AbortController | null>(null);
  const orderStreamsRef = useRef<Record<string, AbortController>>({});

  const ordersById = orders.reduce<Record<string, OrderRecord>>((acc, o) => {
    acc[o.order_id] = o;
    return acc;
  }, {});

  const activeOrderCount = orders.filter(
    (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED"
  ).length;

  const stopAllOrderStreams = useCallback(() => {
    Object.values(orderStreamsRef.current).forEach((ctrl) => ctrl.abort());
    orderStreamsRef.current = {};
  }, []);

  const upsertOrder = useCallback((updated: OrderRecord) => {
    setOrders((prev) => {
      const idx = prev.findIndex((o) => o.order_id === updated.order_id);
      if (idx === -1) return [updated, ...prev];
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
  }, []);

  const startOrderStream = useCallback(
    (authToken: string, orderId: string) => {
      if (orderStreamsRef.current[orderId]) return;
      const controller = new AbortController();
      orderStreamsRef.current[orderId] = controller;

      void streamOrderStatus(
        authToken,
        orderId,
        (orderUpdate) => {
          upsertOrder(orderUpdate);
          if (orderUpdate.status === "DELIVERED" || orderUpdate.status === "CANCELLED") {
            delete orderStreamsRef.current[orderId];
          }
        },
        controller.signal
      )
        .catch(() => {
          // Stream aborted or closed
        })
        .finally(() => {
          if (orderStreamsRef.current[orderId] === controller) {
            delete orderStreamsRef.current[orderId];
          }
        });
    },
    [upsertOrder]
  );

  const hydrateUserData = useCallback(
    async (authToken: string) => {
      const [prof, userCart, userOrders] = await Promise.all([
        fetchProfile(authToken),
        fetchCart(authToken),
        fetchOrders(authToken),
      ]);
      setProfile(prof);
      setCart(userCart);
      setOrders(userOrders.orders);

      const liveOrder = userOrders.orders.find(
        (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED"
      );
      if (liveOrder) {
        setActiveOrderId(liveOrder.order_id);
        startOrderStream(authToken, liveOrder.order_id);
      } else if (userOrders.orders.length > 0) {
        setActiveOrderId(userOrders.orders[0].order_id);
      }
    },
    [startOrderStream]
  );

  // Restore token from localStorage on initial load.
  useEffect(() => {
    const saved =
      typeof window !== "undefined" ? window.localStorage.getItem(TOKEN_STORAGE_KEY) : null;
    if (!saved) return;

    setToken(saved);
    void hydrateUserData(saved).catch(() => {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      setToken(null);
      setProfile(null);
      setCart(null);
      setOrders([]);
    });

    return () => {
      chatAbortRef.current?.abort();
      stopAllOrderStreams();
      stopSpeaking();
    };
  }, [hydrateUserData, stopAllOrderStreams]);

  const handleAuthenticated = useCallback(
    (newToken: string, newProfile: UserProfile, resetChat: boolean) => {
      if (resetChat) {
        chatAbortRef.current?.abort();
        stopAllOrderStreams();
        setMessages([]);
        setSessionId(null);
        setActiveOrderId(null);
        setActiveTab("chat");
      }

      setToken(newToken);
      setProfile(newProfile);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(TOKEN_STORAGE_KEY, newToken);
      }

      void Promise.all([fetchCart(newToken), fetchOrders(newToken)])
        .then(([userCart, userOrders]) => {
          setCart(userCart);
          setOrders(userOrders.orders);
          const liveOrder = userOrders.orders.find(
            (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED"
          );
          if (liveOrder) {
            setActiveOrderId(liveOrder.order_id);
            startOrderStream(newToken, liveOrder.order_id);
          }
        })
        .catch(() => {
          // Ignore transient refresh errors
        });
    },
    [startOrderStream, stopAllOrderStreams]
  );

  const handleLogout = useCallback(() => {
    chatAbortRef.current?.abort();
    stopAllOrderStreams();
    stopSpeaking();
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
    setToken(null);
    setProfile(null);
    setCart(null);
    setOrders([]);
    setActiveOrderId(null);
    setMessages([]);
    setSessionId(null);
    setActiveTab("chat");
  }, [stopAllOrderStreams]);

  const handleSendMessage = useCallback(
    async (text: string) => {
      if (!token || isStreaming) return;

      const userMsg: ChatMessage = {
        id: makeId(),
        role: "user",
        content: text,
      };
      const assistantId = makeId();
      const assistantMsg: ChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        toolCalls: [],
        isStreaming: true,
      };

      setMessages((prev) => [...prev, userMsg, assistantMsg]);
      setIsStreaming(true);

      const controller = new AbortController();
      chatAbortRef.current = controller;

      let accumulatedReply = "";
      let placedOrderId: string | undefined;

      try {
        await streamChatTurn(
          token,
          { session_id: sessionId, message: text },
          {
            onToolCall: ({ name, arguments: args }) => {
              const newTrace: ToolCallTrace = {
                id: makeId(),
                name,
                arguments: args,
                status: "running",
              };
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, toolCalls: [...(m.toolCalls || []), newTrace] }
                    : m
                )
              );
            },
            onToolResult: ({ name, result }) => {
              const blocked = isToolResultBlocked(result);
              setMessages((prev) =>
                prev.map((m) => {
                  if (m.id !== assistantId) return m;
                  const traces = [...(m.toolCalls || [])];
                  for (let i = traces.length - 1; i >= 0; i--) {
                    if (traces[i].name === name && traces[i].status === "running") {
                      traces[i] = {
                        ...traces[i],
                        result,
                        status: blocked ? "blocked" : "success",
                      };
                      break;
                    }
                  }
                  return { ...m, toolCalls: traces };
                })
              );

              if (name === "place_order" && result.ok === true && typeof result.order_id === "string") {
                const newOrder = result as unknown as OrderRecord;
                placedOrderId = newOrder.order_id;
                upsertOrder(newOrder);
                setActiveOrderId(newOrder.order_id);
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId ? { ...m, orderId: newOrder.order_id } : m
                  )
                );
                startOrderStream(token, newOrder.order_id);
              }
            },
            onToken: (piece) => {
              accumulatedReply += piece;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: m.content + piece } : m
                )
              );
            },
            onCartUpdated: (nextCart) => {
              setCart(nextCart);
            },
            onDone: ({ session_id: sid, usage }) => {
              if (sid) setSessionId(sid);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        isStreaming: false,
                        usage,
                        orderId: m.orderId || placedOrderId,
                      }
                    : m
                )
              );
              if (ttsEnabled && accumulatedReply.trim()) {
                speakText(accumulatedReply);
              }
            },
          },
          controller.signal
        );
      } catch (err) {
        const errorMsg =
          err instanceof Error ? err.message : "Failed to connect to Genie.";
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, isStreaming: false, error: errorMsg }
              : m
          )
        );
      } finally {
        setIsStreaming(false);
        if (chatAbortRef.current === controller) {
          chatAbortRef.current = null;
        }
      }
    },
    [token, isStreaming, sessionId, ttsEnabled, upsertOrder, startOrderStream]
  );

  const openModal = useCallback(() => {
    setAuthModalTab(profile ? "edit" : "demo");
    setAuthModalOpen(true);
  }, [profile]);

  /** Switch to Genie Chat and fire a prompt (or open auth modal if signed out). */
  const sendPromptInChat = useCallback(
    (prompt: string) => {
      if (!profile || !token) {
        openModal();
        return;
      }
      setActiveTab("chat");
      void handleSendMessage(prompt);
    },
    [profile, token, openModal, handleSendMessage]
  );

  const handleRemoveCartItem = useCallback(
    async (dishId: string) => {
      if (!token) return;
      const updated = await removeCartItem(token, dishId);
      setCart(updated);
    },
    [token]
  );

  const handleClearCart = useCallback(async () => {
    if (!token) return;
    const updated = await clearCart(token);
    setCart(updated);
  }, [token]);

  const handleCancelOrder = useCallback(
    async (orderId: string) => {
      if (!token) return;
      const updated = await cancelOrder(token, orderId);
      upsertOrder(updated);
      const ctrl = orderStreamsRef.current[orderId];
      if (ctrl) {
        ctrl.abort();
        delete orderStreamsRef.current[orderId];
      }
    },
    [token, upsertOrder]
  );

  const handleSelectOrder = useCallback(
    (orderId: string) => {
      setActiveOrderId(orderId);
      if (!token) return;
      const selected = ordersById[orderId];
      if (selected && selected.status !== "DELIVERED" && selected.status !== "CANCELLED") {
        startOrderStream(token, orderId);
      }
    },
    [token, ordersById, startOrderStream]
  );

  const handleToggleTts = useCallback(() => {
    setTtsEnabled((prev) => {
      if (prev) stopSpeaking();
      return !prev;
    });
  }, []);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#faf8f5]">
      <TopBar
        profile={profile}
        ttsEnabled={ttsEnabled}
        onToggleTts={handleToggleTts}
        onOpenAuthModal={openModal}
      />

      <main className="mx-auto flex min-h-0 w-full max-w-[1600px] flex-1 flex-col lg:flex-row">
        <LeftNavRail
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          profile={profile}
          onOpenAuthModal={openModal}
          activeOrderCount={activeOrderCount}
        />

        {activeTab === "chat" && (
          <ChatPanel
            profile={profile}
            messages={messages}
            orders={orders}
            ordersById={ordersById}
            isStreaming={isStreaming}
            onSendMessage={(msg) => void handleSendMessage(msg)}
            onCancelOrder={handleCancelOrder}
            onOpenAuthModal={openModal}
          />
        )}

        {activeTab === "explore" && (
          <ExploreRestaurantsView
            token={token}
            profile={profile}
            onOrderWithGenie={sendPromptInChat}
            onOpenAuthModal={openModal}
          />
        )}

        {activeTab === "orders" && (
          <OrderHistoryView
            profile={profile}
            orders={orders}
            onCancelOrder={handleCancelOrder}
            onReorder={sendPromptInChat}
            onStartChat={() => setActiveTab("chat")}
            onOpenAuthModal={openModal}
          />
        )}

        {activeTab === "guardrails" && (
          <GuardrailsView
            profile={profile}
            onRunTestPrompt={sendPromptInChat}
            onOpenAuthModal={openModal}
          />
        )}

        <CartOrdersSidebar
          profile={profile}
          cart={cart}
          orders={orders}
          activeOrderId={activeOrderId}
          isStreaming={isStreaming}
          onSelectOrder={handleSelectOrder}
          onRemoveItem={handleRemoveCartItem}
          onClearCart={handleClearCart}
          onCancelOrder={handleCancelOrder}
          onConfirmOrder={() => sendPromptInChat("confirm order")}
        />
      </main>

      <AuthProfileModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        token={token}
        profile={profile}
        onAuthenticated={handleAuthenticated}
        onLogout={handleLogout}
        initialTab={authModalTab}
      />
    </div>
  );
}
