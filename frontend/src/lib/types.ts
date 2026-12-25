export type DietType = "veg" | "jain" | "eggetarian" | "nonveg";

export type NavTab = "chat" | "explore" | "orders" | "guardrails";

export interface RestaurantSummary {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  price_band: number;
  open_hours: string;
  is_open: boolean;
  eta_range_minutes?: {
    min: number;
    max: number;
  };
}

export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export interface UserProfile {
  id: string;
  email: string | null;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: DietType;
  allergens: string[];
  budget: number;
  created_at: string;
}

export interface AuthResponse {
  token: string;
  user: UserProfile;
}

export interface CartItem {
  dish_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  allergens: string[];
  unit_price: number;
  quantity: number;
  line_total: number;
  prep_minutes: number;
}

export interface Cart {
  restaurant_id: string | null;
  restaurant_name: string | null;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  total_amount: number;
  eta_minutes: number;
  user_budget: number;
  exceeds_budget: boolean;
  requires_high_value_confirm: boolean;
}

export interface OrderRecord {
  order_id: string;
  id: string;
  restaurant_id: string;
  restaurant_name: string | null;
  items: CartItem[];
  total_amount: number;
  delivery_address: string;
  eta_minutes: number;
  status: OrderStatus;
  cancellable: boolean;
  created_at: string;
  updated_at: string;
}

export interface ToolCallTrace {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  result?: Record<string, unknown>;
  status: "running" | "success" | "blocked";
}

export interface ChatUsage {
  prompt_tokens: number;
  completion_tokens: number;
  latency_ms: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolCalls?: ToolCallTrace[];
  orderId?: string;
  isStreaming?: boolean;
  usage?: ChatUsage;
  error?: string;
}

export interface SuggestionChip {
  label: string;
  prompt: string;
  tag?: string;
}

export const SUPPORTED_CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
] as const;

export const COMMON_ALLERGENS = [
  "peanut",
  "tree_nut",
  "dairy",
  "gluten",
  "soy",
  "egg",
  "shellfish",
] as const;

export const DIET_OPTIONS: { value: DietType; label: string }[] = [
  { value: "veg", label: "Veg" },
  { value: "jain", label: "Jain" },
  { value: "eggetarian", label: "Eggetarian" },
  { value: "nonveg", label: "Non-Veg" },
];
