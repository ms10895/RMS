import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  CalendarClock,
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  Plus,
  Sparkles,
  UserCheck,
  Users,
  Utensils,
} from 'lucide-react';
import { DEMO_WAITERS } from '../../data/demoData';
import { calculateBillBreakdown, formatPKR } from '../../lib/currency';
import { cn } from '../../lib/utils';
import { useRmsStore } from '../../store/useRmsStore';
import type { DiningArea, RestaurantTable, TableStatus } from '../../types/rms';
import { Button, Card, EmptyState, ModalDialog, StatusTag, type SemanticTone } from '../ui/Primitives';

const STATUS_META: Record<
  TableStatus,
  { label: string; tone: SemanticTone; cardRing: string }
> = {
  AVAILABLE: {
    label: 'Available',
    tone: 'emerald',
    cardRing: 'hover:border-emerald-500/50',
  },
  OCCUPIED: {
    label: 'Occupied',
    tone: 'orange',
    cardRing: 'border-[#FF6B00]/40 hover:border-[#FF6B00]',
  },
  RESERVED: {
    label: 'Reserved',
    tone: 'blue',
    cardRing: 'hover:border-sky-500/50',
  },
  BILLING: {
    label: 'Billing',
    tone: 'amber',
    cardRing: 'border-amber-500/50 hover:border-amber-500',
  },
  CLEANING: {
    label: 'Cleaning',
    tone: 'neutral',
    cardRing: 'hover:border-neutral-400',
  },
};

export const FloorDashboard: React.FC = () => {
  const {
    tables,
    orders,
    selectedTableId,
    selectTable,
    updateTableStatus,
    assignTableWaiter,
    transferTable,
    openWaiterForTable,
    openPosForOrder,
  } = useRmsStore();

  const [areaFilter, setAreaFilter] = useState<'ALL' | DiningArea>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TableStatus>('ALL');
  const [transferModalOpen, setTransferModalOpen] = useState(false);

  const filteredTables = useMemo(() => {
    return tables.filter((t) => {
      const areaOk = areaFilter === 'ALL' || t.area === areaFilter;
      const statusOk = statusFilter === 'ALL' || t.status === statusFilter;
      return areaOk && statusOk;
    });
  }, [tables, areaFilter, statusFilter]);

  const counts = useMemo(() => {
    return {
      total: tables.length,
      available: tables.filter((t) => t.status === 'AVAILABLE').length,
      occupied: tables.filter((t) => t.status === 'OCCUPIED').length,
      billing: tables.filter((t) => t.status === 'BILLING').length,
      reserved: tables.filter((t) => t.status === 'RESERVED').length,
      cleaning: tables.filter((t) => t.status === 'CLEANING').length,
    };
  }, [tables]);

  const selectedTable: RestaurantTable | undefined =
    tables.find((t) => t.id === selectedTableId) ?? tables[0];

  const selectedOrder = selectedTable?.activeOrderId
    ? orders.find((o) => o.id === selectedTable.activeOrderId)
    : undefined;

  const selectedBill = selectedOrder
    ? calculateBillBreakdown(
        selectedOrder.items,
        selectedOrder.discountPercent,
        selectedOrder.taxPercent,
        selectedOrder.serviceChargePercent
      )
    : null;

  const availableTargets = tables.filter(
    (t) => t.status === 'AVAILABLE' && t.id !== selectedTable?.id
  );

  return (
    <div className="space-y-6">
      {/* Top Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'All Tables', value: counts.total, filter: 'ALL' as const },
          { label: 'Available', value: counts.available, filter: 'AVAILABLE' as const },
          { label: 'Occupied', value: counts.occupied, filter: 'OCCUPIED' as const },
          { label: 'Billing', value: counts.billing, filter: 'BILLING' as const },
          { label: 'Reserved', value: counts.reserved, filter: 'RESERVED' as const },
          { label: 'Cleaning', value: counts.cleaning, filter: 'CLEANING' as const },
        ].map((stat) => {
          const active = statusFilter === stat.filter;
          return (
            <button
              key={stat.label}
              onClick={() => setStatusFilter(stat.filter)}
              className={cn(
                'text-left p-4 rounded-2xl border transition-all duration-150 cursor-pointer',
                active
                  ? 'bg-ember-gradient text-white border-transparent glow-orange-border'
                  : 'bg-white dark:bg-[#111111] border-neutral-200 dark:border-neutral-800 hover:border-[#FF6B00]/40'
              )}
            >
              <span
                className={cn(
                  'block text-xs font-medium',
                  active ? 'text-white/80' : 'text-neutral-500 dark:text-neutral-400'
                )}
              >
                {stat.label}
              </span>
              <span className="mt-1 block text-2xl font-bold font-display tabular-nums">
                {stat.value}
              </span>
            </button>
          );
        })}
      </div>

      {/* Area Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-neutral-200/60 dark:bg-[#111111] border border-neutral-200 dark:border-neutral-800 overflow-x-auto">
          {(['ALL', 'Main Dining', 'Rooftop Terrace', 'Private Lounge'] as const).map(
            (area) => (
              <button
                key={area}
                onClick={() => setAreaFilter(area)}
                className={cn(
                  'px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer',
                  areaFilter === area
                    ? 'bg-white dark:bg-[#1C1C1C] text-[#FF6B00] shadow-xs'
                    : 'text-neutral-600 hover:text-[#0A0A0A] dark:text-neutral-400 dark:hover:text-white'
                )}
              >
                {area === 'ALL' ? 'All Dining Areas' : area}
              </button>
            )
          )}
        </div>

        <p className="text-xs text-neutral-500 dark:text-neutral-400">
          Showing {filteredTables.length} of {tables.length} tables · Click any table for controls
        </p>
      </div>

      {/* Main Split: Visual Table Floor + Selected Table Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Floor Grid */}
        <div className="xl:col-span-8">
          {filteredTables.length === 0 ? (
            <EmptyState
              icon={<Utensils className="w-6 h-6" />}
              title="No matching tables"
              description="Adjust your dining area or table status filter to view tables."
              action={
                <Button
                  variant="outline"
                  onClick={() => {
                    setAreaFilter('ALL');
                    setStatusFilter('ALL');
                  }}
                >
                  Reset Filters
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {filteredTables.map((table) => {
                const order = table.activeOrderId
                  ? orders.find((o) => o.id === table.activeOrderId)
                  : undefined;
                const bill = order
                  ? calculateBillBreakdown(
                      order.items,
                      order.discountPercent,
                      order.taxPercent,
                      order.serviceChargePercent
                    )
                  : null;
                const meta = STATUS_META[table.status];
                const isSelected = selectedTable?.id === table.id;

                return (
                  <button
                    key={table.id}
                    onClick={() => selectTable(table.id)}
                    className={cn(
                      'text-left p-5 rounded-2xl bg-white dark:bg-[#111111] border transition-all duration-150 cursor-pointer flex flex-col justify-between min-h-[176px]',
                      meta.cardRing,
                      isSelected
                        ? 'ring-2 ring-[#FF6B00] border-[#FF6B00]'
                        : 'border-neutral-200 dark:border-neutral-800'
                    )}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-xl font-extrabold font-display text-[#0A0A0A] dark:text-white tracking-tight">
                            {table.number}
                          </h3>
                          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                            {table.area} · {table.capacity} Seats
                          </p>
                        </div>
                        <StatusTag tone={meta.tone} label={meta.label} />
                      </div>

                      {table.status === 'RESERVED' && table.reservation && (
                        <div className="mt-4 pt-3 border-t border-neutral-100 dark:border-neutral-800/80 text-xs space-y-1">
                          <p className="font-semibold text-[#0A0A0A] dark:text-white truncate">
                            {table.reservation.guestName}
                          </p>
                          <p className="text-neutral-500 dark:text-neutral-400">
                            {table.reservation.time} · Party of {table.reservation.partySize}
                          </p>
                        </div>
                      )}

                      {(table.status === 'OCCUPIED' || table.status === 'BILLING') && (
                        <div className="mt-4 pt-3 border-t border-neutral-100 dark:border-neutral-800/80 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-neutral-500 dark:text-neutral-400">Guests</span>
                            <span className="font-mono-tabular font-semibold text-[#0A0A0A] dark:text-white">
                              {table.guestCount} / {table.capacity}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-neutral-500 dark:text-neutral-400">Waiter</span>
                            <span className="font-medium text-[#0A0A0A] dark:text-white truncate max-w-[120px]">
                              {table.assignedWaiter ?? 'Unassigned'}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="mt-4 pt-3 border-t border-neutral-100 dark:border-neutral-800/80 flex items-center justify-between gap-2">
                      {bill ? (
                        <span className="text-sm font-bold font-mono-tabular text-[#FF6B00]">
                          {formatPKR(bill.grandTotalRs)}
                        </span>
                      ) : (
                        <span className="text-xs text-neutral-400 dark:text-neutral-500">
                          {table.status === 'AVAILABLE' ? 'Ready to seat' : table.seatedAt ?? 'Standby'}
                        </span>
                      )}

                      {table.seatedAt && (table.status === 'OCCUPIED' || table.status === 'BILLING') && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-neutral-500 dark:text-neutral-400">
                          <Clock className="w-3 h-3" />
                          {table.seatedAt}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Detail Panel */}
        <Card className="xl:col-span-4 p-6 sticky top-22">
          {selectedTable ? (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-[#FF6B00]">Selected Table</p>
                  <h2 className="text-2xl font-extrabold font-display text-[#0A0A0A] dark:text-white mt-0.5">
                    {selectedTable.number}
                  </h2>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    {selectedTable.area} · Capacity {selectedTable.capacity} guests
                  </p>
                </div>
                <StatusTag
                  tone={STATUS_META[selectedTable.status].tone}
                  label={STATUS_META[selectedTable.status].label}
                />
              </div>

              {/* Waiter Assignment */}
              <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800 space-y-2">
                <label className="text-xs font-semibold text-neutral-600 dark:text-neutral-300 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-[#FF6B00]" />
                  <span>Assigned Waiter</span>
                </label>
                <select
                  value={selectedTable.assignedWaiter ?? ''}
                  onChange={(e) => assignTableWaiter(selectedTable.id, e.target.value)}
                  className="w-full h-10 px-3 rounded-xl text-sm bg-[#F8F8F8] dark:bg-[#1C1C1C] border border-neutral-200 dark:border-neutral-800 text-[#0A0A0A] dark:text-white focus:outline-none focus:border-[#FF6B00]"
                >
                  <option value="" disabled>
                    Select a waiter...
                  </option>
                  {DEMO_WAITERS.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>

              {/* Reservation Info */}
              {selectedTable.status === 'RESERVED' && selectedTable.reservation && (
                <div className="p-4 rounded-xl bg-sky-50/70 dark:bg-sky-500/10 border border-sky-200/80 dark:border-sky-500/20 space-y-1.5 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-sky-800 dark:text-sky-300">
                    <CalendarClock className="w-4 h-4" />
                    <span>Reservation Details</span>
                  </div>
                  <p className="text-[#0A0A0A] dark:text-white font-semibold">
                    {selectedTable.reservation.guestName}
                  </p>
                  <p className="text-neutral-600 dark:text-neutral-300">
                    {selectedTable.reservation.time} · {selectedTable.reservation.partySize} Guests ·{' '}
                    {selectedTable.reservation.phone}
                  </p>
                </div>
              )}

              {/* Active Order Details */}
              {selectedOrder && selectedBill ? (
                <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">Active Order</p>
                      <p className="text-sm font-bold font-mono-tabular text-[#0A0A0A] dark:text-white">
                        {selectedOrder.orderNumber}
                      </p>
                    </div>
                    <span className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      {selectedOrder.guestCount} guests
                    </span>
                  </div>

                  <div className="divide-y divide-neutral-100 dark:divide-neutral-800/80 max-h-56 overflow-y-auto pr-1">
                    {selectedOrder.items.map((item) => (
                      <div key={item.id} className="py-2.5 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#0A0A0A] dark:text-white truncate">
                            {item.quantity}x {item.name}
                          </p>
                          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                            {item.station} · {item.status}
                          </p>
                        </div>
                        <span className="text-xs font-mono-tabular font-semibold text-[#0A0A0A] dark:text-white shrink-0">
                          {formatPKR(item.unitPriceRs * item.quantity)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
                    <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                      Estimated Total (incl. Tax & Svc)
                    </span>
                    <span className="text-lg font-extrabold font-mono-tabular text-[#FF6B00]">
                      {formatPKR(selectedBill.grandTotalRs)}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="py-6 text-center border-t border-neutral-100 dark:border-neutral-800">
                  <ChefHat className="w-6 h-6 mx-auto text-neutral-400 mb-2" />
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    No active order on {selectedTable.number}.
                  </p>
                </div>
              )}

              {/* Primary Table Actions */}
              <div className="pt-4 border-t border-neutral-100 dark:border-neutral-800 space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="primary"
                    onClick={() => openWaiterForTable(selectedTable.id)}
                  >
                    <Plus className="w-4 h-4" />
                    <span>{selectedOrder ? 'Add Items' : 'Take Order'}</span>
                  </Button>

                  {selectedOrder ? (
                    <Button
                      variant="dark"
                      onClick={() => openPosForOrder(selectedOrder.id)}
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>View Bill</span>
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      onClick={() =>
                        updateTableStatus(
                          selectedTable.id,
                          selectedTable.status === 'AVAILABLE' ? 'OCCUPIED' : 'AVAILABLE',
                          selectedTable.assignedWaiter ?? DEMO_WAITERS[0],
                          selectedTable.capacity
                        )
                      }
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {selectedTable.status === 'AVAILABLE' ? 'Open Table' : 'Mark Available'}
                      </span>
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!selectedOrder}
                    onClick={() => setTransferModalOpen(true)}
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>Transfer Table</span>
                  </Button>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      updateTableStatus(
                        selectedTable.id,
                        selectedTable.status === 'CLEANING' ? 'AVAILABLE' : 'CLEANING'
                      )
                    }
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {selectedTable.status === 'CLEANING' ? 'Finish Cleaning' : 'Request Cleaning'}
                    </span>
                  </Button>
                </div>
              </div>
            </div>
          ) : null}
        </Card>
      </div>

      {/* Transfer Table Modal */}
      <ModalDialog
        open={transferModalOpen}
        onClose={() => setTransferModalOpen(false)}
        title={`Transfer ${selectedTable?.number ?? ''}`}
        subtitle="Move active order and guests to an available table"
      >
        {availableTargets.length === 0 ? (
          <p className="text-sm text-neutral-500">
            No available tables right now to transfer to.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {availableTargets.map((target) => (
              <button
                key={target.id}
                onClick={() => {
                  if (selectedTable) {
                    transferTable(selectedTable.id, target.id);
                    setTransferModalOpen(false);
                  }
                }}
                className="p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:border-[#FF6B00] text-left transition-colors cursor-pointer"
              >
                <p className="text-sm font-bold text-[#0A0A0A] dark:text-white">
                  {target.number}
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {target.area} · {target.capacity} seats
                </p>
              </button>
            ))}
          </div>
        )}
      </ModalDialog>
    </div>
  );
};
