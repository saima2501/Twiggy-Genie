import type {
  AuthResponse,
  Cart,
  ChatUsage,
  DietType,
  OrderRecord,
  RestaurantSummary,
  UserProfile,
} from "./types";

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
).replace(/\/+$/, "");

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

async function parseErrorMessage(resp: Response): Promise<{ message: string; code?: string }> {
  try {
    const body = (await resp.json()) as Record<string, unknown>;
    if (body.error && typeof body.error === "object") {
      const errObj = body.error as Record<string, unknown>;
      return {
        message: String(errObj.message || `Request failed (${resp.status})`),
        code: typeof errObj.code === "string" ? errObj.code : undefined,
      };
    }
    if (typeof body.detail === "string") {
      return { message: body.detail };
    }
    if (Array.isArray(body.detail) && body.detail.length > 0) {
      const first = body.detail[0] as Record<string, unknown>;
      return { message: String(first.msg || "Validation error") };
    }
  } catch {
    // ignore JSON parse errors
  }
  return { message: `Request failed with status ${resp.status}` };
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const resp = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (!resp.ok) {
    const { message, code } = await parseErrorMessage(resp);
    throw new ApiError(message, resp.status, code);
  }
  return (await resp.json()) as T;
}

export async function signup(payload: {
  email: string;
  password: string;
  city: string;
  address: string;
  diet: DietType;
  allergens: string[];
  budget: number;
}): Promise<AuthResponse> {
  return apiRequest<AuthResponse>("/api/auth/signup", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function login(payload: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  return apiRequest<AuthResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function createEvalToken(payload: {
  diet: DietType;
  allergens: string[];
  city: string;
  budget: number;
}): Promise<{ token: string }> {
  return apiRequest<{ token: string }>("/api/eval/token", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchProfile(token: string): Promise<UserProfile> {
  return apiRequest<UserProfile>("/api/profile", { method: "GET" }, token);
}

export async function updateProfile(
  token: string,
  payload: Partial<{
    city: string;
    address: string;
    diet: DietType;
    allergens: string[];
    budget: number;
  }>
): Promise<UserProfile> {
  return apiRequest<UserProfile>(
    "/api/profile",
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
    token
  );
}

export async function fetchCart(token: string): Promise<Cart> {
  return apiRequest<Cart>("/api/cart", { method: "GET" }, token);
}

export async function removeCartItem(token: string, dishId: string): Promise<Cart> {
  return apiRequest<Cart>(
    `/api/cart/items/${encodeURIComponent(dishId)}`,
    { method: "DELETE" },
    token
  );
}

export async function clearCart(token: string): Promise<Cart> {
  return apiRequest<Cart>("/api/cart", { method: "DELETE" }, token);
}

export async function fetchOrders(
  token: string
): Promise<{ orders: OrderRecord[]; count: number }> {
  return apiRequest<{ orders: OrderRecord[]; count: number }>(
    "/api/orders",
    { method: "GET" },
    token
  );
}

export async function fetchRestaurants(
  token: string,
  params: {
    city?: string;
    cuisine?: string;
    query?: string;
    only_open?: boolean;
    limit?: number;
  } = {}
): Promise<{ restaurants: RestaurantSummary[]; count: number; city: string | null }> {
  const qs = new URLSearchParams();
  if (params.city) qs.set("city", params.city);
  if (params.cuisine) qs.set("cuisine", params.cuisine);
  if (params.query) qs.set("query", params.query);
  if (params.only_open !== undefined) qs.set("only_open", String(params.only_open));
  qs.set("limit", String(params.limit ?? 50));
  return apiRequest<{ restaurants: RestaurantSummary[]; count: number; city: string | null }>(
    `/api/restaurants?${qs.toString()}`,
    { method: "GET" },
    token
  );
}

export async function cancelOrder(token: string, orderId: string): Promise<OrderRecord> {
  return apiRequest<OrderRecord>(
    `/api/orders/${encodeURIComponent(orderId)}/cancel`,
    { method: "POST" },
    token
  );
}

interface ParsedSSEEvent {
  event: string;
  data: string;
}

/** Parse a streaming Response body emitting standard SSE event/data frames. */
async function consumeSSEStream(
  resp: Response,
  onEvent: (ev: ParsedSSEEvent) => void
): Promise<void> {
  if (!resp.body) {
    throw new Error("Response body is empty");
  }
  const reader = resp.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  const flushBlock = (block: string) => {
    const trimmed = block.trim();
    if (!trimmed) return;
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of trimmed.split(/\r?\n/)) {
      if (line.startsWith(":")) continue;
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length > 0) {
      onEvent({ event: eventName, data: dataLines.join("\n") });
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() ?? "";
    for (const block of blocks) {
      flushBlock(block);
    }
  }

  if (buffer.trim()) {
    flushBlock(buffer);
  }
}

export interface ChatStreamCallbacks {
  onToolCall: (data: { name: string; arguments: Record<string, unknown> }) => void;
  onToolResult: (data: { name: string; result: Record<string, unknown> }) => void;
  onToken: (content: string) => void;
  onCartUpdated: (cart: Cart) => void;
  onDone: (data: { session_id: string; usage: ChatUsage }) => void;
}

export async function streamChatTurn(
  token: string,
  payload: { session_id?: string | null; message: string },
  callbacks: ChatStreamCallbacks,
  signal?: AbortSignal
): Promise<void> {
  const resp = await fetch(`${API_BASE_URL}/api/chat/stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      Accept: "text/event-stream",
    },
    body: JSON.stringify({
      session_id: payload.session_id || undefined,
      message: payload.message,
    }),
    signal,
  });

  if (!resp.ok) {
    const { message, code } = await parseErrorMessage(resp);
    throw new ApiError(message, resp.status, code);
  }

  await consumeSSEStream(resp, ({ event, data }) => {
    try {
      const parsed = JSON.parse(data) as Record<string, unknown>;
      switch (event) {
        case "tool_call":
          callbacks.onToolCall({
            name: String(parsed.name || ""),
            arguments: (parsed.arguments as Record<string, unknown>) || {},
          });
          break;
        case "tool_result":
          callbacks.onToolResult({
            name: String(parsed.name || ""),
            result: (parsed.result as Record<string, unknown>) || {},
          });
          break;
        case "token":
          callbacks.onToken(String(parsed.content || ""));
          break;
        case "cart_updated":
          callbacks.onCartUpdated(parsed as unknown as Cart);
          break;
        case "done":
          callbacks.onDone({
            session_id: String(parsed.session_id || ""),
            usage: parsed.usage as ChatUsage,
          });
          break;
        default:
          break;
      }
    } catch {
      // Ignore malformed SSE event chunks
    }
  });
}

export async function streamOrderStatus(
  token: string,
  orderId: string,
  onStatus: (order: OrderRecord) => void,
  signal?: AbortSignal
): Promise<void> {
  const resp = await fetch(
    `${API_BASE_URL}/api/orders/${encodeURIComponent(orderId)}/stream`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "text/event-stream",
      },
      signal,
    }
  );

  if (!resp.ok) {
    const { message, code } = await parseErrorMessage(resp);
    throw new ApiError(message, resp.status, code);
  }

  await consumeSSEStream(resp, ({ event, data }) => {
    if (event === "status") {
      try {
        onStatus(JSON.parse(data) as OrderRecord);
      } catch {
        // Ignore malformed SSE frame
      }
    }
  });
}
