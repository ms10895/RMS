import React, { useMemo, useState } from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  LogIn,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Search,
  Sun,
  UserCog,
} from 'lucide-react';
import { DEMO_USERS, ROLE_LABELS } from '../../lib/permissions';
import { cn } from '../../lib/utils';
import { useRmsStore } from '../../store/useRmsStore';
import type { ModuleRoute, ThemeMode, UserRole } from '../../types/rms';
import { useFirebase } from '../FirebaseProvider';

const ROUTE_TITLES: Record<ModuleRoute, { section: string; title: string }> = {
  owner: { section: 'Dashboards', title: 'Owner & Executive Analytics' },
  floor: { section: 'Dashboards', title: 'Live Restaurant Floor' },
  waiter: { section: 'Dashboards', title: 'Waiter Order Taking' },
  kitchen: { section: 'Dashboards', title: 'Kitchen Display System' },
  pos: { section: 'Dashboards', title: 'Cashier POS & Billing' },
  menu: { section: 'Operations', title: 'Menu & Catalog Management' },
  inventory: { section: 'Operations', title: 'Inventory & Recipes' },
  suppliers: { section: 'Operations', title: 'Suppliers & Purchases' },
  customers: { section: 'Operations', title: 'Customer Directory' },
  employees: { section: 'Administration', title: 'Employees & Shifts' },
  expenses: { section: 'Operations', title: 'Expense Ledger' },
  reports: { section: 'Operations', title: 'Financial Reports' },
  'users-roles': { section: 'Administration', title: 'Users, Roles & Permissions' },
  settings: { section: 'Administration', title: 'Restaurant Settings' },
  'audit-logs': { section: 'Administration', title: 'Security & Audit Logs' },
};

export const Header: React.FC = () => {
  const {
    theme,
    setTheme,
    setMobileNavOpen,
    activeRoute,
    setActiveRoute,
    activeRole,
    setActiveRole,
    globalSearch,
    setGlobalSearch,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    tables,
    orders,
    menuItems,
    selectTable,
    openPosForOrder,
  } = useRmsStore();

  const { firebaseUser, signInWithGoogle, signOutUser } = useFirebase();
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;
  const currentUser = DEMO_USERS[activeRole];
  const displayName = firebaseUser?.displayName || currentUser.name;
  const displayEmail = firebaseUser?.email || currentUser.email;
  const displayAvatar = firebaseUser?.photoURL || currentUser.avatarUrl;
  const breadcrumb = ROUTE_TITLES[activeRoute];

  const searchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return [];
    const tableHits = tables
      .filter((t) => t.number.toLowerCase().includes(q) || t.area.toLowerCase().includes(q))
      .slice(0, 3)
      .map((t) => ({
        id: t.id,
        label: `Table ${t.number}`,
        meta: `${t.area} · ${t.status}`,
        action: () => {
          selectTable(t.id);
          setActiveRoute('floor');
          setGlobalSearch('');
        },
      }));

    const orderHits = orders
      .filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(q) ||
          (o.invoiceNumber ?? '').toLowerCase().includes(q) ||
          (o.tableNumber ?? '').toLowerCase().includes(q)
      )
      .slice(0, 3)
      .map((o) => ({
        id: o.id,
        label: o.orderNumber,
        meta: `${o.tableNumber ?? o.orderType} · ${o.status}`,
        action: () => {
          openPosForOrder(o.id);
          setGlobalSearch('');
        },
      }));

    const menuHits = menuItems
      .filter((m) => m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q))
      .slice(0, 3)
      .map((m) => ({
        id: m.id,
        label: m.name,
        meta: `${m.category} · Rs. ${m.priceRs}`,
        action: () => {
          setActiveRoute('waiter');
          setGlobalSearch('');
        },
      }));

    return [...tableHits, ...orderHits, ...menuHits];
  }, [globalSearch, tables, orders, menuItems, selectTable, setActiveRoute, openPosForOrder, setGlobalSearch]);

  const themeOptions: { mode: ThemeMode; label: string; icon: React.ReactNode }[] = [
    { mode: 'light', label: 'Light', icon: <Sun className="w-3.5 h-3.5" /> },
    { mode: 'dark', label: 'Dark', icon: <Moon className="w-3.5 h-3.5" /> },
    { mode: 'system', label: 'System', icon: <Monitor className="w-3.5 h-3.5" /> },
  ];

  return (
    <header className="h-16 sticky top-0 z-20 bg-white/95 dark:bg-[#0A0A0A]/95 backdrop-blur-md border-b border-neutral-200 dark:border-neutral-800/90 px-4 lg:px-6 flex items-center justify-between gap-4">
      {/* Left: Mobile trigger + Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={() => setMobileNavOpen(true)}
          aria-label="Open navigation"
          className="lg:hidden p-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 cursor-pointer"
        >
          <Menu className="w-4 h-4" />
        </button>

        <nav aria-label="Breadcrumb" className="min-w-0 flex items-center gap-2 text-sm">
          <span className="hidden sm:inline text-neutral-400 dark:text-neutral-500 whitespace-nowrap">
            Ember & Saffron
          </span>
          <span className="hidden sm:inline text-neutral-300 dark:text-neutral-700">/</span>
          <span className="hidden md:inline text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
            {breadcrumb.section}
          </span>
          <span className="hidden md:inline text-neutral-300 dark:text-neutral-700">/</span>
          <h1 className="font-display font-bold text-[#0A0A0A] dark:text-white truncate">
            {breadcrumb.title}
          </h1>
        </nav>
      </div>

      {/* Right: Search, Theme Switcher, Notifications, Profile/Role */}
      <div className="flex items-center gap-2.5 shrink-0">
        {/* Global Search */}
        <div className="relative hidden md:block w-60 lg:w-72">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={globalSearch}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
            onChange={(e) => setGlobalSearch(e.target.value)}
            placeholder="Search tables, orders, menu..."
            className="w-full h-9 pl-9 pr-3 rounded-xl text-xs bg-[#F8F8F8] dark:bg-[#111111] border border-neutral-200 dark:border-neutral-800 text-[#0A0A0A] dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-[#FF6B00] transition-colors"
          />
          {searchFocused && searchResults.length > 0 && (
            <div className="absolute left-0 right-0 mt-1.5 rounded-xl bg-white dark:bg-[#111111] border border-neutral-200 dark:border-neutral-800 shadow-xl py-1.5 z-40">
              {searchResults.map((hit) => (
                <button
                  key={hit.id}
                  onMouseDown={hit.action}
                  className="w-full px-3 py-2 text-left hover:bg-neutral-50 dark:hover:bg-[#1C1C1C] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="text-xs font-semibold text-[#0A0A0A] dark:text-white truncate">
                    {hit.label}
                  </span>
                  <span className="text-[11px] text-neutral-500 dark:text-neutral-400 shrink-0">
                    {hit.meta}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Theme Switcher */}
        <div
          role="group"
          aria-label="Theme mode"
          className="hidden sm:flex items-center p-0.5 rounded-xl bg-neutral-100 dark:bg-[#111111] border border-neutral-200 dark:border-neutral-800"
        >
          {themeOptions.map((opt) => (
            <button
              key={opt.mode}
              onClick={() => setTheme(opt.mode)}
              title={`${opt.label} Theme`}
              className={cn(
                'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                theme === opt.mode
                  ? 'bg-white dark:bg-[#1C1C1C] text-[#FF6B00] shadow-xs'
                  : 'text-neutral-500 hover:text-[#0A0A0A] dark:text-neutral-400 dark:hover:text-white'
              )}
            >
              {opt.icon}
              <span className="hidden xl:inline">{opt.label}</span>
            </button>
          ))}
        </div>

        {/* Notification Center */}
        <div className="relative">
          <button
            onClick={() => {
              setNotifOpen((v) => !v);
              setProfileOpen(false);
            }}
            aria-label="Notifications"
            className="relative h-9 w-9 rounded-xl flex items-center justify-center bg-[#F8F8F8] dark:bg-[#111111] border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 hover:border-[#FF6B00]/50 transition-colors cursor-pointer"
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-md bg-[#FF6B00] text-white text-[10px] font-bold font-mono-tabular flex items-center justify-center">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-white dark:bg-[#111111] border border-neutral-200 dark:border-neutral-800 shadow-2xl z-40 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-200 dark:border-neutral-800">
                <span className="text-sm font-bold font-display text-[#0A0A0A] dark:text-white">
                  Notifications
                </span>
                <button
                  onClick={markAllNotificationsRead}
                  className="text-xs font-medium text-[#FF6B00] hover:underline cursor-pointer"
                >
                  Mark all read
                </button>
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800/80">
                {notifications.map((n) => (
                  <button
                    key={n.id}
                    onClick={() => {
                      markNotificationRead(n.id);
                      if (n.targetRoute) setActiveRoute(n.targetRoute);
                      setNotifOpen(false);
                    }}
                    className={cn(
                      'w-full px-4 py-3 text-left transition-colors hover:bg-neutral-50 dark:hover:bg-[#1C1C1C] cursor-pointer',
                      !n.read && 'bg-[#FFF0E5]/40 dark:bg-[#FF6B00]/5'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#0A0A0A] dark:text-white">
                        {n.title}
                      </span>
                      <span className="text-[11px] font-mono-tabular text-neutral-400 shrink-0">
                        {n.timeLabel}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1 line-clamp-2">
                      {n.description}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* User Profile & Role Switcher */}
        <div className="relative">
          <button
            onClick={() => {
              setProfileOpen((v) => !v);
              setNotifOpen(false);
            }}
            className="flex items-center gap-2.5 h-9 pl-1.5 pr-2.5 rounded-xl bg-[#F8F8F8] dark:bg-[#111111] border border-neutral-200 dark:border-neutral-800 hover:border-[#FF6B00]/50 transition-colors cursor-pointer"
          >
            {displayAvatar ? (
              <img
                src={displayAvatar}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="w-6 h-6 rounded-lg object-cover shrink-0"
              />
            ) : (
              <div className="w-6 h-6 rounded-lg bg-[#FF6B00] text-white text-xs font-bold flex items-center justify-center shrink-0">
                {displayName.charAt(0)}
              </div>
            )}
            <div className="hidden sm:block text-left">
              <span className="block text-xs font-semibold text-[#0A0A0A] dark:text-white leading-none">
                {displayName}
              </span>
              <span className="block text-[10px] text-[#FF6B00] font-medium mt-0.5 leading-none">
                {ROLE_LABELS[activeRole]}
              </span>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
          </button>

          {profileOpen && (
            <div className="absolute right-0 mt-2 w-64 rounded-2xl bg-white dark:bg-[#111111] border border-neutral-200 dark:border-neutral-800 shadow-2xl z-40 p-2">
              <div className="px-3 py-2 border-b border-neutral-100 dark:border-neutral-800 space-y-2">
                <div>
                  <p className="text-xs font-semibold text-[#0A0A0A] dark:text-white">
                    {displayName}
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                    {displayEmail}
                  </p>
                </div>
                {firebaseUser ? (
                  <button
                    onClick={() => {
                      void signOutUser();
                      setProfileOpen(false);
                    }}
                    className="w-full py-1.5 px-2.5 rounded-lg text-xs font-medium bg-neutral-100 dark:bg-[#1C1C1C] hover:bg-neutral-200 dark:hover:bg-[#262626] text-[#0A0A0A] dark:text-white flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      void signInWithGoogle();
                      setProfileOpen(false);
                    }}
                    className="w-full py-1.5 px-2.5 rounded-lg text-xs font-semibold bg-orange-action text-white flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Sign In with Google</span>
                  </button>
                )}
              </div>

              {/* Mobile Theme Switcher */}
              <div className="sm:hidden px-2 py-2 border-b border-neutral-100 dark:border-neutral-800">
                <p className="text-[11px] font-medium text-neutral-500 mb-1.5 px-1">Theme</p>
                <div className="grid grid-cols-3 gap-1">
                  {themeOptions.map((opt) => (
                    <button
                      key={opt.mode}
                      onClick={() => setTheme(opt.mode)}
                      className={cn(
                        'py-1.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1 cursor-pointer',
                        theme === opt.mode
                          ? 'bg-[#FF6B00] text-white'
                          : 'bg-neutral-100 dark:bg-[#1C1C1C] text-neutral-600 dark:text-neutral-300'
                      )}
                    >
                      {opt.icon}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2">
                <p className="px-3 pb-1 text-[11px] font-semibold text-neutral-400 flex items-center gap-1.5">
                  <UserCog className="w-3.5 h-3.5" />
                  <span>Preview Role Access</span>
                </p>
                {(Object.keys(ROLE_LABELS) as UserRole[]).map((role) => (
                  <button
                    key={role}
                    onClick={() => {
                      setActiveRole(role);
                      setProfileOpen(false);
                    }}
                    className={cn(
                      'w-full px-3 py-2 rounded-xl text-xs flex items-center justify-between cursor-pointer transition-colors',
                      activeRole === role
                        ? 'bg-[#FFF0E5] text-[#C84E00] dark:bg-[#FF6B00]/15 dark:text-[#FF8C32] font-semibold'
                        : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-[#1C1C1C]'
                    )}
                  >
                    <span>{ROLE_LABELS[role]}</span>
                    {activeRole === role && <Check className="w-3.5 h-3.5" />}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
