export type ThemeMode = 'light' | 'dark' | 'system';

export type UserRole =
  | 'OWNER'
  | 'ADMIN'
  | 'MANAGER'
  | 'WAITER'
  | 'KITCHEN'
  | 'CASHIER';

export type ModuleRoute =
  | 'owner'
  | 'floor'
  | 'waiter'
  | 'kitchen'
  | 'pos'
  | 'menu'
  | 'inventory'
  | 'suppliers'
  | 'customers'
  | 'employees'
  | 'expenses'
  | 'reports'
  | 'users-roles'
  | 'settings'
  | 'audit-logs';

export type TableStatus =
  | 'AVAILABLE'
  | 'OCCUPIED'
  | 'RESERVED'
  | 'BILLING'
  | 'CLEANING';

export type DiningArea = 'Main Dining' | 'Rooftop Terrace' | 'Private Lounge';

export type OrderType = 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY';

export type KitchenStation =
  | 'General'
  | 'Grill'
  | 'Fryer'
  | 'Pizza'
  | 'Drinks'
  | 'Desserts';

export type KitchenTicketStatus =
  | 'NEW'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'READY'
  | 'SERVED';

export type PaymentMethod =
  | 'CASH'
  | 'CARD'
  | 'BANK_TRANSFER'
  | 'DIGITAL_WALLET';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatarUrl?: string;
  branchName: string;
}

export interface ProductVariant {
  id: string;
  name: string;
  priceDeltaRs: number;
}

export interface ModifierOption {
  id: string;
  name: string;
  priceRs: number;
}

export interface MenuItem {
  id: string;
  name: string;
  category: string;
  station: KitchenStation;
  priceRs: number;
  description: string;
  imageUrl?: string;
  available: boolean;
  prepMinutes: number;
  variants?: ProductVariant[];
  modifiers?: ModifierOption[];
}

export interface OrderItem {
  id: string;
  menuItemId: string;
  name: string;
  station: KitchenStation;
  quantity: number;
  unitPriceRs: number;
  variantName?: string;
  modifiers: { name: string; priceRs: number }[];
  notes?: string;
  status: KitchenTicketStatus;
  ticketNumber?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  tableId?: string;
  tableNumber?: string;
  orderType: OrderType;
  guestCount: number;
  waiterName: string;
  customerName?: string;
  customerPhone?: string;
  items: OrderItem[];
  discountPercent: number;
  taxPercent: number;
  serviceChargePercent: number;
  paidAmountRs: number;
  status: 'OPEN' | 'BILLING' | 'PAID' | 'HELD' | 'VOIDED';
  createdAt: string;
  invoiceNumber?: string;
}

export interface RestaurantTable {
  id: string;
  number: string;
  area: DiningArea;
  capacity: number;
  guestCount: number;
  status: TableStatus;
  assignedWaiter?: string;
  activeOrderId?: string;
  seatedAt?: string;
  reservation?: {
    guestName: string;
    time: string;
    partySize: number;
    phone: string;
  };
}

export interface KitchenTicket {
  id: string;
  ticketNumber: string;
  orderId: string;
  orderNumber: string;
  tableNumber: string;
  orderType: OrderType;
  waiterName: string;
  station: KitchenStation;
  status: KitchenTicketStatus;
  priority: 'NORMAL' | 'HIGH' | 'RUSH';
  createdAt: string;
  elapsedMinutes: number;
  items: {
    id: string;
    name: string;
    quantity: number;
    variantName?: string;
    modifiers: string[];
    notes?: string;
    ready: boolean;
    station: KitchenStation;
  }[];
}

export interface NotificationItem {
  id: string;
  title: string;
  description: string;
  timeLabel: string;
  type: 'kitchen' | 'floor' | 'payment' | 'inventory';
  read: boolean;
  targetRoute?: ModuleRoute;
}

export interface PaymentRecord {
  id: string;
  invoiceNumber: string;
  orderNumber: string;
  tableNumber: string;
  amountRs: number;
  method: PaymentMethod;
  reference?: string;
  cashierName: string;
  timestamp: string;
}

export interface CashSessionSummary {
  sessionId: string;
  cashierName: string;
  openedAt: string;
  openingBalanceRs: number;
  cashReceivedRs: number;
  cashPaidOutRs: number;
  cardSalesRs: number;
  bankTransferRs: number;
}
