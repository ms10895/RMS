import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Database,
  FileText,
  Package,
  Receipt,
  RotateCcw,
  Settings,
  ShieldCheck,
  Truck,
  UserCheck,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { DEMO_LOW_STOCK, DEMO_MENU_ITEMS, RESTAURANT_INFO } from '../data/demoData';
import { formatPKR } from '../lib/currency';
import { ROLE_LABELS } from '../lib/permissions';
import { useRmsStore } from '../store/useRmsStore';
import type { ModuleRoute, UserRole } from '../types/rms';
import { Button, Card, StatusTag } from './ui/Primitives';

interface LocalDbStatus {
  dbPath: string;
  seeded: boolean;
  restaurants: number;
  tables: number;
  products: number;
  orders: number;
  kitchenTickets: number;
  payments: number;
  ingredients: number;
  users: number;
}

const MODULE_INFO: Record<
  Exclude<ModuleRoute, 'owner' | 'floor' | 'waiter' | 'kitchen' | 'pos'>,
  { title: string; phase: string; description: string; icon: React.ReactNode }
> = {
  menu: {
    title: 'Menu, Categories, Variants & Modifiers',
    phase: 'Phase 4',
    description:
      'Manage menu categories, dish pricing in PKR, portion variants, add-on modifiers, and kitchen station routing.',
    icon: <UtensilsCrossed className="w-5 h-5" />,
  },
  inventory: {
    title: 'Ingredients, Recipes & Stock Movements',
    phase: 'Phase 10',
    description:
      'Track raw ingredient stock levels, define dish BOM recipes, and audit automatic consumption deductions.',
    icon: <Package className="w-5 h-5" />,
  },
  suppliers: {
    title: 'Suppliers & Purchase Orders',
    phase: 'Phase 10',
    description:
      'Manage vendor profiles, create purchase orders, and receive goods into stock with transaction safety.',
    icon: <Truck className="w-5 h-5" />,
  },
  customers: {
    title: 'Customer Directory & Reservations',
    phase: 'Phase 5',
    description:
      'Maintain guest profiles, visit history, credit balances, and table reservation schedules.',
    icon: <Users className="w-5 h-5" />,
  },
  employees: {
    title: 'Staff Profiles & Shift Roster',
    phase: 'Phase 3',
    description:
      'Track waiters, chefs, cashiers, shift assignments, and individual sales performance.',
    icon: <UserCheck className="w-5 h-5" />,
  },
  expenses: {
    title: 'Operating Expenses Ledger',
    phase: 'Phase 9',
    description:
      'Record utilities, rent, maintenance, and daily petty cash payouts in PKR for accurate net profit.',
    icon: <Receipt className="w-5 h-5" />,
  },
  reports: {
    title: 'Financial & Tax Reports',
    phase: 'Phase 9',
    description:
      'Export daily Z-reports, GST summaries, P&L statements, and item-level margin reports.',
    icon: <BarChart3 className="w-5 h-5" />,
  },
  'users-roles': {
    title: 'Users, Roles & RBAC Matrix',
    phase: 'Phase 3',
    description:
      'Manage login accounts, password hashing, and server-side permission enforcement per role.',
    icon: <ShieldCheck className="w-5 h-5" />,
  },
  settings: {
    title: 'Restaurant & Tax Configuration',
    phase: 'Phase 2',
    description:
      'Configure restaurant profile, branch details, PKR currency formatting, GST %, and local SQLite database seeding.',
    icon: <Settings className="w-5 h-5" />,
  },
  'audit-logs': {
    title: 'Security & Transaction Audit Logs',
    phase: 'Phase 3',
    description:
      'Immutable record of voids, discounts, stock adjustments, role updates, and cash drawer closings.',
    icon: <FileText className="w-5 h-5" />,
  },
};

export const SharedModuleView: React.FC<{
  route: Exclude<ModuleRoute, 'owner' | 'floor' | 'waiter' | 'kitchen' | 'pos'>;
}> = ({ route }) => {
  const { setActiveRoute, fetchBootstrap, pushToast } = useRmsStore();
  const [seeding, setSeeding] = useState(false);
  const [dbStatus, setDbStatus] = useState<LocalDbStatus | null>(null);
  const info = MODULE_INFO[route];

  const loadDbStatus = async () => {
    try {
      const res = await fetch('/api/db/status');
      if (res.ok) {
        const data = (await res.json()) as LocalDbStatus;
        setDbStatus(data);
      }
    } catch {
      // Ignore if offline
    }
  };

  useEffect(() => {
    if (route === 'settings') {
      void loadDbStatus();
    }
  }, [route]);

  const handleSeed = async (reset = false) => {
    setSeeding(true);
    try {
      const res = await fetch('/api/db/seed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reset }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to seed local database');
      }
      setDbStatus(data.status);
      await fetchBootstrap();
      pushToast({
        title: reset ? 'Local Database Reset & Seeded' : 'Local Database Verified',
        description: `SQLite records ready: ${data.status.tables} tables, ${data.status.products} dishes, ${data.status.orders} orders.`,
        variant: 'success',
      });
    } catch (error) {
      pushToast({
        title: 'Database Action Failed',
        description: error instanceof Error ? error.message : 'Unable to reach local server.',
        variant: 'error',
      });
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card className="p-6 bg-ember-gradient text-white border-transparent flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-white/15">{info.icon}</span>
            <StatusTag tone="neutral" label={`Scheduled: ${info.phase}`} />
          </div>
          <h2 className="text-xl font-bold font-display">{info.title}</h2>
          <p className="text-xs text-white/80 max-w-2xl">{info.description}</p>
        </div>

        <Button variant="dark" onClick={() => setActiveRoute('owner')}>
          Back to Owner Overview
        </Button>
      </Card>

      {route === 'menu' && (
        <Card className="p-6">
          <h3 className="text-base font-bold font-display mb-4">
            Catalog Preview ({DEMO_MENU_ITEMS.length} Dishes)
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500">
                  <th className="py-2.5 pr-4">Dish Name</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">KDS Station</th>
                  <th className="py-2.5 pl-4 text-right">Base Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                {DEMO_MENU_ITEMS.map((m) => (
                  <tr key={m.id}>
                    <td className="py-3 pr-4 font-semibold text-[#0A0A0A] dark:text-white">
                      {m.name}
                    </td>
                    <td className="py-3 px-4 text-neutral-500">{m.category}</td>
                    <td className="py-3 px-4 text-neutral-500">{m.station}</td>
                    <td className="py-3 pl-4 text-right font-mono-tabular font-bold text-[#FF6B00]">
                      {formatPKR(m.priceRs)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {route === 'inventory' && (
        <Card className="p-6">
          <h3 className="text-base font-bold font-display mb-4">
            Low Stock Watchlist Preview
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {DEMO_LOW_STOCK.map((item) => (
              <div
                key={item.id}
                className="p-4 rounded-xl bg-[#F8F8F8] dark:bg-[#1C1C1C] border border-neutral-200 dark:border-neutral-800 flex items-center justify-between"
              >
                <div>
                  <p className="text-sm font-bold">{item.name}</p>
                  <p className="text-xs text-neutral-500">
                    Reorder at {item.reorderAt} · {item.supplier}
                  </p>
                </div>
                <StatusTag tone="amber" label={item.remaining} />
              </div>
            ))}
          </div>
        </Card>
      )}

      {route === 'settings' && (
        <div className="space-y-6">
          <Card className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <p className="text-neutral-500">Restaurant Name</p>
              <p className="text-sm font-bold mt-0.5">{RESTAURANT_INFO.name}</p>
            </div>
            <div>
              <p className="text-neutral-500">Default Currency & Locale</p>
              <p className="text-sm font-bold mt-0.5">PKR — Pakistani Rupee (Rs.) · en-PK</p>
            </div>
            <div>
              <p className="text-neutral-500">Tax & Service Charge</p>
              <p className="text-sm font-bold mt-0.5">
                GST {RESTAURANT_INFO.taxPercent}% · Service {RESTAURANT_INFO.serviceChargePercent}%
              </p>
            </div>
            <div>
              <p className="text-neutral-500">Address</p>
              <p className="text-sm font-bold mt-0.5">{RESTAURANT_INFO.address}</p>
            </div>
          </Card>

          <Card className="p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-base font-bold font-display flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#FF6B00]" />
                  <span>Local SQLite Database & Seed Data (Phase 2)</span>
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Local relational database stored at <span className="font-mono-tabular">{dbStatus?.dbPath ?? './data/emberplate.db'}</span> via Express API.
                </p>
              </div>
              {dbStatus?.seeded ? (
                <StatusTag
                  tone="emerald"
                  label="SQLite Seeded"
                  icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                />
              ) : (
                <StatusTag tone="amber" label="Checking Database" />
              )}
            </div>

            {dbStatus && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                <div className="p-3 rounded-xl bg-[#F8F8F8] dark:bg-[#1C1C1C]">
                  <span className="text-[11px] text-neutral-500">Tables</span>
                  <p className="text-lg font-bold font-mono-tabular">{dbStatus.tables}</p>
                </div>
                <div className="p-3 rounded-xl bg-[#F8F8F8] dark:bg-[#1C1C1C]">
                  <span className="text-[11px] text-neutral-500">Products</span>
                  <p className="text-lg font-bold font-mono-tabular">{dbStatus.products}</p>
                </div>
                <div className="p-3 rounded-xl bg-[#F8F8F8] dark:bg-[#1C1C1C]">
                  <span className="text-[11px] text-neutral-500">Orders</span>
                  <p className="text-lg font-bold font-mono-tabular">{dbStatus.orders}</p>
                </div>
                <div className="p-3 rounded-xl bg-[#F8F8F8] dark:bg-[#1C1C1C]">
                  <span className="text-[11px] text-neutral-500">Users</span>
                  <p className="text-lg font-bold font-mono-tabular">{dbStatus.users}</p>
                </div>
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <Button
                variant="primary"
                disabled={seeding}
                onClick={() => void handleSeed(false)}
              >
                <Database className="w-4 h-4" />
                <span>{seeding ? 'Working...' : 'Verify / Seed Local DB'}</span>
              </Button>
              <Button
                variant="outline"
                disabled={seeding}
                onClick={() => void handleSeed(true)}
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reset & Re-Seed Demo Data</span>
              </Button>
            </div>
          </Card>
        </div>
      )}

      {route === 'users-roles' && (
        <Card className="p-6">
          <h3 className="text-base font-bold font-display mb-3">
            Configured System Roles
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {(Object.keys(ROLE_LABELS) as UserRole[]).map((role) => (
              <div
                key={role}
                className="p-4 rounded-xl bg-[#F8F8F8] dark:bg-[#1C1C1C] border border-neutral-200 dark:border-neutral-800"
              >
                <p className="text-sm font-bold text-[#0A0A0A] dark:text-white">
                  {ROLE_LABELS[role]}
                </p>
                <p className="text-xs text-neutral-500 mt-1">
                  Role Code: <span className="font-mono-tabular">{role}</span>
                </p>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
};
