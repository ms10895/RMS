import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChefHat,
  CreditCard,
  LayoutGrid,
  ShoppingBag,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ANALYTICS_CATEGORY_PERFORMANCE,
  ANALYTICS_DAILY_SALES,
  ANALYTICS_LEAST_PRODUCTS,
  ANALYTICS_ORDER_TYPES,
  ANALYTICS_PAYMENT_METHODS,
  ANALYTICS_TOP_PRODUCTS,
  ANALYTICS_TOP_STAFF,
  DEMO_LOW_STOCK,
} from '../../data/demoData';
import { formatPKR } from '../../lib/currency';
import { cn } from '../../lib/utils';
import { useRmsStore } from '../../store/useRmsStore';
import { Button, Card, KpiCard, StatusTag } from '../ui/Primitives';

type DateRangeKey = 'TODAY' | 'YESTERDAY' | '7D' | '30D' | 'MONTH' | 'CUSTOM';

const RANGE_MULTIPLIERS: Record<DateRangeKey, { label: string; mult: number }> = {
  TODAY: { label: 'Today', mult: 1 },
  YESTERDAY: { label: 'Yesterday', mult: 0.92 },
  '7D': { label: 'Last 7 Days', mult: 5.8 },
  '30D': { label: 'Last 30 Days', mult: 24.4 },
  MONTH: { label: 'This Month', mult: 19.2 },
  CUSTOM: { label: 'Custom Range', mult: 12.5 },
};

const ORANGE_PALETTE = ['#FF6B00', '#FF8C32', '#1C1C1C', '#737373'];

export const OwnerDashboard: React.FC = () => {
  const { tables, kitchenTickets, payments, setActiveRoute } = useRmsStore();
  const [dateRange, setDateRange] = useState<DateRangeKey>('7D');
  const [customFrom, setCustomFrom] = useState('2026-12-01');
  const [customTo, setCustomTo] = useState('2026-12-12');

  const mult = RANGE_MULTIPLIERS[dateRange].mult;

  const activeTablesCount = tables.filter(
    (t) => t.status === 'OCCUPIED' || t.status === 'BILLING'
  ).length;
  const pendingKdsCount = kitchenTickets.filter(
    (k) => k.status === 'NEW' || k.status === 'ACCEPTED' || k.status === 'PREPARING'
  ).length;

  const todaySalesRs = 322000;
  const totalRevenueRs = Math.round(todaySalesRs * mult);
  const grossProfitRs = Math.round(totalRevenueRs * 0.64);
  const netProfitRs = Math.round(totalRevenueRs * 0.27);
  const totalOrders = Math.round(138 * mult);
  const avgOrderValueRs = Math.round(totalRevenueRs / Math.max(1, totalOrders));

  const chartSeries = useMemo(
    () =>
      ANALYTICS_DAILY_SALES.map((d) => ({
        ...d,
        revenueRs: Math.round(d.revenueRs * (dateRange === 'TODAY' ? 0.2 : 1)),
        expensesRs: Math.round(d.expensesRs * (dateRange === 'TODAY' ? 0.2 : 1)),
      })),
    [dateRange]
  );

  return (
    <div className="space-y-6">
      {/* Header Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            Phase 1 Demo Analytics · Figures scale interactively across date presets
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-200/70 dark:bg-[#111111] border border-neutral-200 dark:border-neutral-800 overflow-x-auto">
            {(Object.keys(RANGE_MULTIPLIERS) as DateRangeKey[]).map((key) => (
              <button
                key={key}
                onClick={() => setDateRange(key)}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors',
                  dateRange === key
                    ? 'bg-[#FF6B00] text-white'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-[#0A0A0A] dark:hover:text-white'
                )}
              >
                {RANGE_MULTIPLIERS[key].label}
              </button>
            ))}
          </div>

          {dateRange === 'CUSTOM' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="h-9 px-2.5 rounded-xl text-xs bg-white dark:bg-[#111111] border border-neutral-200 dark:border-neutral-800"
              />
              <span className="text-xs text-neutral-400">to</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="h-9 px-2.5 rounded-xl text-xs bg-white dark:bg-[#111111] border border-neutral-200 dark:border-neutral-800"
              />
            </div>
          )}
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        <KpiCard
          accent
          title="Today's Sales"
          value={formatPKR(todaySalesRs)}
          subtitle="Live shift gross"
          delta="+14.2%"
          icon={<TrendingUp className="w-5 h-5" />}
        />
        <KpiCard
          title={`Revenue (${RANGE_MULTIPLIERS[dateRange].label})`}
          value={formatPKR(totalRevenueRs)}
          subtitle={`${totalOrders} orders`}
          delta="+11.8%"
          icon={<Wallet className="w-5 h-5" />}
        />
        <KpiCard
          title="Gross Profit (64%)"
          value={formatPKR(grossProfitRs)}
          subtitle="After food cost"
          delta="+3.1%"
          icon={<CreditCard className="w-5 h-5" />}
        />
        <KpiCard
          title="Net Profit (27%)"
          value={formatPKR(netProfitRs)}
          subtitle={`Avg order ${formatPKR(avgOrderValueRs)}`}
          delta="+6.4%"
          icon={<ShoppingBag className="w-5 h-5" />}
        />
        <KpiCard
          title="Live Floor & Kitchen"
          value={`${activeTablesCount}/${tables.length} Tables`}
          subtitle={`${pendingKdsCount} KDS active · ${DEMO_LOW_STOCK.length} low stock`}
          icon={<LayoutGrid className="w-5 h-5" />}
        />
      </div>

      {/* Revenue vs Expense Chart + Payment Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <Card className="xl:col-span-8 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold font-display text-[#0A0A0A] dark:text-white">
                Revenue & Expense Performance (PKR)
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Daily revenue against operating costs
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <span className="inline-flex items-center gap-1.5 text-neutral-600 dark:text-neutral-300">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#FF6B00]" />
                Revenue
              </span>
              <span className="inline-flex items-center gap-1.5 text-neutral-600 dark:text-neutral-300">
                <span className="w-2.5 h-2.5 rounded-xs bg-neutral-400 dark:bg-neutral-600" />
                Expenses
              </span>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartSeries} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="emberRevenueGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#FF6B00" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#FF6B00" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(115,115,115,0.18)" />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#737373' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#737373' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                />
                <Tooltip
                  formatter={(value: unknown) => [formatPKR(Number(value)), '']}
                  contentStyle={{
                    backgroundColor: '#111111',
                    borderColor: '#262626',
                    borderRadius: '12px',
                    color: '#FFFFFF',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenueRs"
                  name="Revenue"
                  stroke="#FF6B00"
                  strokeWidth={2.5}
                  fill="url(#emberRevenueGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="expensesRs"
                  name="Expenses"
                  stroke="#737373"
                  strokeWidth={1.8}
                  fill="transparent"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Sales by Payment Method & Order Type */}
        <Card className="xl:col-span-4 p-6 space-y-5">
          <div>
            <h2 className="text-base font-bold font-display text-[#0A0A0A] dark:text-white">
              Payment Methods
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Share of settled collections
            </p>
          </div>

          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={ANALYTICS_PAYMENT_METHODS}
                  dataKey="valueRs"
                  nameKey="name"
                  innerRadius={48}
                  outerRadius={72}
                  paddingAngle={3}
                >
                  {ANALYTICS_PAYMENT_METHODS.map((_, idx) => (
                    <Cell key={idx} fill={ORANGE_PALETTE[idx % ORANGE_PALETTE.length]} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value: unknown) => [formatPKR(Number(value)), '']}
                  contentStyle={{
                    backgroundColor: '#111111',
                    borderColor: '#262626',
                    borderRadius: '12px',
                    color: '#FFFFFF',
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-2">
            {ANALYTICS_PAYMENT_METHODS.map((pm, idx) => (
              <div key={pm.name} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-neutral-600 dark:text-neutral-300">
                  <span
                    className="w-2.5 h-2.5 rounded-xs shrink-0"
                    style={{ backgroundColor: ORANGE_PALETTE[idx % ORANGE_PALETTE.length] }}
                  />
                  {pm.name}
                </span>
                <span className="font-mono-tabular font-semibold text-[#0A0A0A] dark:text-white">
                  {pm.share}% · {formatPKR(pm.valueRs)}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
            <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
              Order Channels
            </p>
            {ANALYTICS_ORDER_TYPES.map((ot) => (
              <div key={ot.type} className="flex items-center justify-between text-xs">
                <span>
                  {ot.type} ({ot.orders})
                </span>
                <span className="font-mono-tabular font-semibold">{formatPKR(ot.revenueRs)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Category Performance + Best/Least Selling Products */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-6 p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold font-display text-[#0A0A0A] dark:text-white">
              Category Performance
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Sales contribution & gross margin by menu category
            </p>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={ANALYTICS_CATEGORY_PERFORMANCE}
                layout="vertical"
                margin={{ top: 0, right: 16, left: 20, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(115,115,115,0.15)" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: '#737373' }}
                  tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="category"
                  width={120}
                  tick={{ fontSize: 11, fill: '#737373' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value: unknown) => [formatPKR(Number(value)), 'Sales']}
                  contentStyle={{
                    backgroundColor: '#111111',
                    borderColor: '#262626',
                    borderRadius: '12px',
                    color: '#FFFFFF',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="salesRs" fill="#FF6B00" radius={[0, 6, 6, 0]} barSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="lg:col-span-6 p-6 space-y-5">
          <div>
            <h2 className="text-base font-bold font-display text-[#0A0A0A] dark:text-white">
              Best-Selling & Slow-Moving Dishes
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Volume & revenue velocity across menu items
            </p>
          </div>

          <div className="space-y-2">
            {ANALYTICS_TOP_PRODUCTS.map((p) => (
              <div
                key={p.name}
                className="flex items-center justify-between py-2 border-b border-neutral-100 dark:border-neutral-800/80 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[#0A0A0A] dark:text-white truncate">
                    {p.name}
                  </p>
                  <p className="text-[11px] text-neutral-500">
                    {p.qty} portions sold ·{' '}
                    <span className="text-emerald-600 dark:text-emerald-400">{p.trend}</span>
                  </p>
                </div>
                <span className="font-mono-tabular font-bold text-[#FF6B00] shrink-0">
                  {formatPKR(p.revenueRs)}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-2">
            <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-2">
              Least-Selling Items (Watchlist)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {ANALYTICS_LEAST_PRODUCTS.map((lp) => (
                <div
                  key={lp.name}
                  className="p-3 rounded-xl bg-[#F8F8F8] dark:bg-[#1C1C1C] text-xs"
                >
                  <p className="font-semibold text-[#0A0A0A] dark:text-white truncate">
                    {lp.name}
                  </p>
                  <p className="text-[11px] text-neutral-500 mt-1 font-mono-tabular">
                    {lp.qty} sold · {formatPKR(lp.revenueRs)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>

      {/* Bottom Operational Feeds: Top Staff, Recent Transactions, Low Inventory */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-4 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold font-display text-[#0A0A0A] dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-[#FF6B00]" />
              <span>Top Staff</span>
            </h2>
            <Button variant="ghost" size="sm" onClick={() => setActiveRoute('employees')}>
              View All
            </Button>
          </div>
          <div className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
            {ANALYTICS_TOP_STAFF.map((st) => (
              <div key={st.name} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <p className="font-semibold text-[#0A0A0A] dark:text-white">{st.name}</p>
                  <p className="text-[11px] text-neutral-500">
                    {st.tablesServed} tables · Avg {formatPKR(st.avgTicketRs)}
                  </p>
                </div>
                <span className="font-mono-tabular font-bold text-[#0A0A0A] dark:text-white">
                  {formatPKR(st.salesRs)}
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="lg:col-span-4 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold font-display text-[#0A0A0A] dark:text-white flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-[#FF6B00]" />
              <span>Recent Transactions</span>
            </h2>
            <Button variant="ghost" size="sm" onClick={() => setActiveRoute('pos')}>
              Open POS
            </Button>
          </div>
          <div className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
            {payments.slice(0, 4).map((p) => (
              <div key={p.id} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <p className="font-semibold font-mono-tabular text-[#0A0A0A] dark:text-white">
                    {p.invoiceNumber}
                  </p>
                  <p className="text-[11px] text-neutral-500">
                    {p.tableNumber} · {p.method} · {p.timestamp}
                  </p>
                </div>
                <span className="font-mono-tabular font-bold text-emerald-600 dark:text-emerald-400">
                  {formatPKR(p.amountRs)}
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="lg:col-span-4 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold font-display text-[#0A0A0A] dark:text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#FF6B00]" />
              <span>Low Inventory Alerts</span>
            </h2>
            <Button variant="ghost" size="sm" onClick={() => setActiveRoute('inventory')}>
              Restock
            </Button>
          </div>
          <div className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
            {DEMO_LOW_STOCK.map((item) => (
              <div key={item.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-[#0A0A0A] dark:text-white truncate">
                    {item.name}
                  </p>
                  <p className="text-[11px] text-neutral-500 truncate">{item.supplier}</p>
                </div>
                <StatusTag tone="amber" label={`${item.remaining} left`} />
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between text-xs">
            <span className="text-neutral-500 flex items-center gap-1.5">
              <ChefHat className="w-3.5 h-3.5 text-[#FF6B00]" />
              Kitchen Avg Prep Time
            </span>
            <span className="font-mono-tabular font-bold text-[#0A0A0A] dark:text-white">
              12.4 mins
            </span>
          </div>
        </Card>
      </div>
    </div>
  );
};
