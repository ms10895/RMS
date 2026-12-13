import { create } from 'zustand';
import {
  DEMO_CASH_SESSION,
  DEMO_KITCHEN_TICKETS,
  DEMO_MENU_ITEMS,
  DEMO_NOTIFICATIONS,
  DEMO_ORDERS,
  DEMO_PAYMENTS,
  DEMO_TABLES,
} from '../data/demoData';
import { calculateBillBreakdown } from '../lib/currency';
import { canAccessRoute, ROLE_DEFAULT_ROUTE } from '../lib/permissions';
import type {
  CashSessionSummary,
  KitchenStation,
  KitchenTicket,
  KitchenTicketStatus,
  MenuItem,
  ModuleRoute,
  NotificationItem,
  Order,
  OrderItem,
  OrderType,
  PaymentMethod,
  PaymentRecord,
  RestaurantTable,
  TableStatus,
  ThemeMode,
  UserRole,
} from '../types/rms';

const THEME_STORAGE_KEY = 'emberplate-rms-theme';

function getStoredTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (stored === 'light' || stored === 'dark' || stored === 'system') {
    return stored;
  }
  return 'dark';
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: 'success' | 'error' | 'info';
}

interface RmsState {
  // UI & Shell state
  theme: ThemeMode;
  sidebarCollapsed: boolean;
  mobileNavOpen: boolean;
  activeRoute: ModuleRoute;
  activeRole: UserRole;
  globalSearch: string;
  toasts: ToastMessage[];

  // Phase 1 Demo Domain State (in-memory interactive demo store)
  tables: RestaurantTable[];
  orders: Order[];
  menuItems: MenuItem[];
  kitchenTickets: KitchenTicket[];
  payments: PaymentRecord[];
  cashSession: CashSessionSummary;
  notifications: NotificationItem[];
  selectedTableId: string | null;
  waiterActiveTableId: string;
  posActiveOrderId: string;

  // Actions
  setTheme: (mode: ThemeMode) => void;
  toggleSidebar: () => void;
  setMobileNavOpen: (open: boolean) => void;
  setActiveRoute: (route: ModuleRoute) => void;
  setActiveRole: (role: UserRole) => void;
  setGlobalSearch: (query: string) => void;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  dbLoaded: boolean;
  fetchBootstrap: () => Promise<void>;

  // Floor Actions (Demo)
  selectTable: (tableId: string | null) => void;
  updateTableStatus: (tableId: string, status: TableStatus, waiterName?: string, guestCount?: number) => void;
  assignTableWaiter: (tableId: string, waiterName: string) => void;
  transferTable: (fromTableId: string, toTableId: string) => void;
  openWaiterForTable: (tableId: string) => void;
  openPosForOrder: (orderId: string) => void;

  // Waiter Order Actions (Demo)
  setWaiterActiveTable: (tableId: string) => void;
  submitWaiterOrder: (payload: {
    tableId?: string;
    orderType: OrderType;
    guestCount: number;
    waiterName: string;
    customerName?: string;
    items: Omit<OrderItem, 'id' | 'status' | 'ticketNumber'>[];
  }) => void;

  // Kitchen Display Actions (Demo)
  advanceKitchenTicket: (ticketId: string, nextStatus: KitchenTicketStatus) => void;
  toggleKitchenItemReady: (ticketId: string, itemId: string) => void;

  // Cashier POS Actions (Demo)
  setPosActiveOrder: (orderId: string) => void;
  applyOrderDiscount: (orderId: string, discountPercent: number) => void;
  holdOrResumeOrder: (orderId: string) => void;
  recordDemoPayment: (payload: {
    orderId: string;
    splits: { method: PaymentMethod; amountRs: number; reference?: string }[];
    cashierName: string;
  }) => void;
}

export const useRmsStore = create<RmsState>((set, get) => ({
  theme: getStoredTheme(),
  sidebarCollapsed: false,
  mobileNavOpen: false,
  activeRoute: 'owner',
  activeRole: 'OWNER',
  globalSearch: '',
  toasts: [],

  tables: DEMO_TABLES,
  orders: DEMO_ORDERS,
  menuItems: DEMO_MENU_ITEMS,
  kitchenTickets: DEMO_KITCHEN_TICKETS,
  payments: DEMO_PAYMENTS,
  cashSession: DEMO_CASH_SESSION,
  notifications: DEMO_NOTIFICATIONS,
  selectedTableId: 'tbl-01',
  waiterActiveTableId: 'tbl-05',
  posActiveOrderId: 'ord-1040',
  dbLoaded: false,

  setTheme: (mode) => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(THEME_STORAGE_KEY, mode);
    }
    set({ theme: mode });
  },

  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setMobileNavOpen: (open) => set({ mobileNavOpen: open }),

  setActiveRoute: (route) => {
    const role = get().activeRole;
    if (!canAccessRoute(role, route)) {
      get().pushToast({
        title: 'Access Restricted',
        description: `Switch role to view ${route} module.`,
        variant: 'error',
      });
      return;
    }
    set({ activeRoute: route, mobileNavOpen: false });
  },

  setActiveRole: (role) => {
    const defaultRoute = ROLE_DEFAULT_ROUTE[role];
    set({ activeRole: role, activeRoute: defaultRoute, mobileNavOpen: false });
    get().pushToast({
      title: `Switched demo role to ${role}`,
      description: `Navigated to default dashboard.`,
      variant: 'info',
    });
  },

  setGlobalSearch: (query) => set({ globalSearch: query }),

  pushToast: (toast) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...toast, id }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 3800);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  markNotificationRead: (id) =>
    set((s) => ({
      notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    })),

  markAllNotificationsRead: () =>
    set((s) => ({
      notifications: s.notifications.map((n) => ({ ...n, read: true })),
    })),

  fetchBootstrap: async () => {
    try {
      const res = await fetch('/api/bootstrap');
      if (!res.ok) return;
      const data = await res.json();
      set((s) => ({
        tables: Array.isArray(data.tables) && data.tables.length > 0 ? data.tables : s.tables,
        menuItems:
          Array.isArray(data.menuItems) && data.menuItems.length > 0
            ? data.menuItems.map((m: MenuItem) => {
                const fallback = s.menuItems.find((x) => x.id === m.id);
                return {
                  ...m,
                  modifiers: m.modifiers ?? fallback?.modifiers,
                };
              })
            : s.menuItems,
        orders: Array.isArray(data.orders) && data.orders.length > 0 ? data.orders : s.orders,
        kitchenTickets:
          Array.isArray(data.kitchenTickets) && data.kitchenTickets.length > 0
            ? data.kitchenTickets
            : s.kitchenTickets,
        payments:
          Array.isArray(data.payments) && data.payments.length > 0
            ? [...data.payments, ...DEMO_PAYMENTS.filter((dp) => dp.id !== 'pay-4')]
            : s.payments,
        cashSession: data.cashSession ?? s.cashSession,
        dbLoaded: true,
      }));
    } catch {
      // Retain default state if server API is unavailable
    }
  },

  selectTable: (tableId) => set({ selectedTableId: tableId }),

  updateTableStatus: (tableId, status, waiterName, guestCount) => {
    set((s) => ({
      tables: s.tables.map((t) =>
        t.id === tableId
          ? {
              ...t,
              status,
              assignedWaiter: waiterName ?? (status === 'AVAILABLE' ? undefined : t.assignedWaiter),
              guestCount:
                guestCount !== undefined
                  ? guestCount
                  : status === 'AVAILABLE' || status === 'CLEANING'
                    ? 0
                    : t.guestCount || 2,
              seatedAt:
                status === 'AVAILABLE'
                  ? undefined
                  : status === 'OCCUPIED' && !t.seatedAt
                    ? 'Just now'
                    : t.seatedAt,
              activeOrderId: status === 'AVAILABLE' || status === 'CLEANING' ? undefined : t.activeOrderId,
            }
          : t
      ),
    }));
    get().pushToast({
      title: 'Table Status Updated',
      description: `Table marked as ${status.toLowerCase()}.`,
      variant: 'success',
    });
  },

  assignTableWaiter: (tableId, waiterName) => {
    set((s) => ({
      tables: s.tables.map((t) => (t.id === tableId ? { ...t, assignedWaiter: waiterName } : t)),
    }));
    get().pushToast({
      title: 'Waiter Assigned',
      description: `${waiterName} assigned to table.`,
      variant: 'success',
    });
  },

  transferTable: (fromTableId, toTableId) => {
    const state = get();
    const source = state.tables.find((t) => t.id === fromTableId);
    const target = state.tables.find((t) => t.id === toTableId);
    if (!source || !target || target.status !== 'AVAILABLE') {
      get().pushToast({
        title: 'Transfer Unavailable',
        description: 'Target table must be Available.',
        variant: 'error',
      });
      return;
    }

    set((s) => ({
      tables: s.tables.map((t) => {
        if (t.id === fromTableId) {
          return {
            ...t,
            status: 'CLEANING',
            guestCount: 0,
            assignedWaiter: undefined,
            activeOrderId: undefined,
            seatedAt: 'Transferred',
          };
        }
        if (t.id === toTableId) {
          return {
            ...t,
            status: source.status,
            guestCount: source.guestCount,
            assignedWaiter: source.assignedWaiter,
            activeOrderId: source.activeOrderId,
            seatedAt: source.seatedAt,
          };
        }
        return t;
      }),
      orders: s.orders.map((o) =>
        o.id === source.activeOrderId
          ? { ...o, tableId: target.id, tableNumber: target.number }
          : o
      ),
      kitchenTickets: s.kitchenTickets.map((kt) =>
        kt.orderId === source.activeOrderId ? { ...kt, tableNumber: target.number } : kt
      ),
      selectedTableId: target.id,
    }));

    get().pushToast({
      title: 'Table Transferred',
      description: `Moved order from ${source.number} to ${target.number}.`,
      variant: 'success',
    });
  },

  openWaiterForTable: (tableId) => {
    set({ waiterActiveTableId: tableId, activeRoute: 'waiter' });
  },

  openPosForOrder: (orderId) => {
    set({ posActiveOrderId: orderId, activeRoute: 'pos' });
  },

  setWaiterActiveTable: (tableId) => set({ waiterActiveTableId: tableId }),

  submitWaiterOrder: ({ tableId, orderType, guestCount, waiterName, customerName, items }) => {
    if (items.length === 0) return;
    const state = get();
    const ticketNum = `KOT-${894 + state.kitchenTickets.length}`;
    const existingOrder =
      orderType === 'DINE_IN' && tableId
        ? state.orders.find((o) => o.tableId === tableId && o.status !== 'PAID' && o.status !== 'VOIDED')
        : undefined;

    const newOrderItems: OrderItem[] = items.map((item, idx) => ({
      ...item,
      id: `oi-${Date.now()}-${idx}`,
      status: 'NEW',
      ticketNumber: ticketNum,
    }));

    let orderId = existingOrder?.id;
    let orderNumber = existingOrder?.orderNumber;
    const tableObj = state.tables.find((t) => t.id === tableId);
    const tableLabel = orderType === 'DINE_IN' ? tableObj?.number ?? 'T-01' : orderType === 'TAKEAWAY' ? 'Takeaway' : 'Delivery';

    if (existingOrder) {
      set((s) => ({
        orders: s.orders.map((o) =>
          o.id === existingOrder.id ? { ...o, items: [...o.items, ...newOrderItems] } : o
        ),
      }));
    } else {
      const nextNum = 1045 + state.orders.length;
      orderId = `ord-${nextNum}`;
      orderNumber = `ORD-${nextNum}`;
      const newOrder: Order = {
        id: orderId,
        orderNumber,
        tableId: orderType === 'DINE_IN' ? tableId : undefined,
        tableNumber: tableLabel,
        orderType,
        guestCount,
        waiterName,
        customerName,
        items: newOrderItems,
        discountPercent: 0,
        taxPercent: 16,
        serviceChargePercent: orderType === 'DINE_IN' ? 5 : 0,
        paidAmountRs: 0,
        status: 'OPEN',
        createdAt: 'Just now',
        invoiceNumber: `INV-2026-${4100 + state.orders.length + 1}`,
      };

      set((s) => ({
        orders: [newOrder, ...s.orders],
        tables:
          orderType === 'DINE_IN' && tableId
            ? s.tables.map((t) =>
                t.id === tableId
                  ? {
                      ...t,
                      status: 'OCCUPIED',
                      guestCount,
                      assignedWaiter: waiterName,
                      activeOrderId: orderId,
                      seatedAt: 'Just now',
                    }
                  : t
              )
            : s.tables,
      }));
    }

    const primaryStation: KitchenStation = items[0]?.station ?? 'General';
    const newTicket: KitchenTicket = {
      id: `kt-${Date.now()}`,
      ticketNumber: ticketNum,
      orderId: orderId!,
      orderNumber: orderNumber!,
      tableNumber: tableLabel,
      orderType,
      waiterName,
      station: primaryStation,
      status: 'NEW',
      priority: 'NORMAL',
      createdAt: 'Just now',
      elapsedMinutes: 0,
      items: items.map((it, i) => ({
        id: `kti-${Date.now()}-${i}`,
        name: it.name,
        quantity: it.quantity,
        variantName: it.variantName,
        modifiers: it.modifiers.map((m) => m.name),
        notes: it.notes,
        ready: false,
        station: it.station,
      })),
    };

    set((s) => ({
      kitchenTickets: [newTicket, ...s.kitchenTickets],
      notifications: [
        {
          id: `notif-${Date.now()}`,
          title: `New Ticket ${ticketNum} Sent`,
          description: `${tableLabel} (${items.length} item line${items.length > 1 ? 's' : ''}) submitted by ${waiterName}.`,
          timeLabel: 'Just now',
          type: 'kitchen',
          read: false,
          targetRoute: 'kitchen',
        },
        ...s.notifications,
      ],
    }));

    get().pushToast({
      title: existingOrder ? `Added to ${orderNumber}` : `Created ${orderNumber}`,
      description: `Dispatched ${ticketNum} to Kitchen Display.`,
      variant: 'success',
    });
  },

  advanceKitchenTicket: (ticketId, nextStatus) => {
    const ticket = get().kitchenTickets.find((kt) => kt.id === ticketId);
    if (!ticket) return;

    set((s) => ({
      kitchenTickets: s.kitchenTickets.map((kt) =>
        kt.id === ticketId
          ? {
              ...kt,
              status: nextStatus,
              items:
                nextStatus === 'READY' || nextStatus === 'SERVED'
                  ? kt.items.map((it) => ({ ...it, ready: true }))
                  : kt.items,
            }
          : kt
      ),
      orders: s.orders.map((o) =>
        o.id === ticket.orderId
          ? {
              ...o,
              items: o.items.map((oi) =>
                oi.ticketNumber === ticket.ticketNumber ? { ...oi, status: nextStatus } : oi
              ),
            }
          : o
      ),
      notifications:
        nextStatus === 'READY'
          ? [
              {
                id: `notif-${Date.now()}`,
                title: `${ticket.ticketNumber} Ready for Pickup`,
                description: `${ticket.tableNumber} order ready for ${ticket.waiterName}.`,
                timeLabel: 'Just now',
                type: 'kitchen',
                read: false,
                targetRoute: 'waiter',
              },
              ...s.notifications,
            ]
          : s.notifications,
    }));

    get().pushToast({
      title: `${ticket.ticketNumber} → ${nextStatus}`,
      description: `Order for ${ticket.tableNumber} updated.`,
      variant: 'success',
    });
  },

  toggleKitchenItemReady: (ticketId, itemId) => {
    set((s) => ({
      kitchenTickets: s.kitchenTickets.map((kt) => {
        if (kt.id !== ticketId) return kt;
        const updatedItems = kt.items.map((it) =>
          it.id === itemId ? { ...it, ready: !it.ready } : it
        );
        const allReady = updatedItems.every((it) => it.ready);
        return {
          ...kt,
          items: updatedItems,
          status: allReady ? 'READY' : kt.status === 'NEW' ? 'PREPARING' : kt.status,
        };
      }),
    }));
  },

  setPosActiveOrder: (orderId) => set({ posActiveOrderId: orderId }),

  applyOrderDiscount: (orderId, discountPercent) => {
    set((s) => ({
      orders: s.orders.map((o) => (o.id === orderId ? { ...o, discountPercent } : o)),
    }));
    get().pushToast({
      title: 'Discount Applied',
      description: `${discountPercent}% discount updated on bill.`,
      variant: 'info',
    });
  },

  holdOrResumeOrder: (orderId) => {
    const order = get().orders.find((o) => o.id === orderId);
    if (!order) return;
    const nextStatus = order.status === 'HELD' ? 'BILLING' : 'HELD';
    set((s) => ({
      orders: s.orders.map((o) => (o.id === orderId ? { ...o, status: nextStatus } : o)),
    }));
    get().pushToast({
      title: nextStatus === 'HELD' ? 'Bill Placed on Hold' : 'Bill Resumed',
      description: `${order.orderNumber} is now ${nextStatus.toLowerCase()}.`,
      variant: 'info',
    });
  },

  recordDemoPayment: ({ orderId, splits, cashierName }) => {
    const order = get().orders.find((o) => o.id === orderId);
    if (!order) return;

    const totalSplit = splits.reduce((acc, sp) => acc + sp.amountRs, 0);
    if (totalSplit <= 0) return;

    const breakdown = calculateBillBreakdown(
      order.items,
      order.discountPercent,
      order.taxPercent,
      order.serviceChargePercent
    );

    const newPaidAmount = order.paidAmountRs + totalSplit;
    const fullyPaid = newPaidAmount >= breakdown.grandTotalRs;

    const newRecords: PaymentRecord[] = splits.map((sp, i) => ({
      id: `pay-${Date.now()}-${i}`,
      invoiceNumber: order.invoiceNumber ?? `INV-${order.orderNumber}`,
      orderNumber: order.orderNumber,
      tableNumber: order.tableNumber ?? 'Takeaway',
      amountRs: sp.amountRs,
      method: sp.method,
      reference: sp.reference,
      cashierName,
      timestamp: 'Just now',
    }));

    const cashAdded = splits
      .filter((s) => s.method === 'CASH')
      .reduce((acc, s) => acc + s.amountRs, 0);
    const cardAdded = splits
      .filter((s) => s.method === 'CARD')
      .reduce((acc, s) => acc + s.amountRs, 0);
    const bankAdded = splits
      .filter((s) => s.method === 'BANK_TRANSFER' || s.method === 'DIGITAL_WALLET')
      .reduce((acc, s) => acc + s.amountRs, 0);

    set((s) => ({
      orders: s.orders.map((o) =>
        o.id === orderId
          ? {
              ...o,
              paidAmountRs: newPaidAmount,
              status: fullyPaid ? 'PAID' : 'BILLING',
            }
          : o
      ),
      payments: [...newRecords, ...s.payments],
      cashSession: {
        ...s.cashSession,
        cashReceivedRs: s.cashSession.cashReceivedRs + cashAdded,
        cardSalesRs: s.cashSession.cardSalesRs + cardAdded,
        bankTransferRs: s.cashSession.bankTransferRs + bankAdded,
      },
      tables:
        fullyPaid && order.tableId
          ? s.tables.map((t) =>
              t.id === order.tableId
                ? {
                    ...t,
                    status: 'CLEANING',
                    guestCount: 0,
                    activeOrderId: undefined,
                    seatedAt: 'Paid just now',
                  }
                : t
            )
          : s.tables,
    }));

    get().pushToast({
      title: fullyPaid ? 'Payment Settled' : 'Partial Payment Recorded',
      description: `${order.orderNumber} updated (${fullyPaid ? 'Table moved to Cleaning' : 'Balance remains'}).`,
      variant: 'success',
    });
  },
}));
