import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CashierDashboard } from './components/dashboards/CashierDashboard';
import { FloorDashboard } from './components/dashboards/FloorDashboard';
import { KitchenDashboard } from './components/dashboards/KitchenDashboard';
import { OwnerDashboard } from './components/dashboards/OwnerDashboard';
import { WaiterDashboard } from './components/dashboards/WaiterDashboard';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { SharedModuleView } from './components/SharedModuleView';
import { ToastContainer } from './components/ui/Primitives';
import { cn } from './lib/utils';
import { useRmsStore } from './store/useRmsStore';
import type { ModuleRoute } from './types/rms';

const QUICK_DASHBOARD_TABS: { route: ModuleRoute; label: string }[] = [
  { route: 'owner', label: 'Owner Analytics' },
  { route: 'floor', label: 'Live Floor' },
  { route: 'waiter', label: 'Waiter Orders' },
  { route: 'kitchen', label: 'Kitchen Display' },
  { route: 'pos', label: 'Cashier POS' },
];

export default function App() {
  const { theme, activeRoute, setActiveRoute, fetchBootstrap } = useRmsStore();

  useEffect(() => {
    void fetchBootstrap();
  }, [fetchBootstrap]);

  // Sync light / dark / system theme onto document.documentElement
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const isDark = theme === 'dark' || (theme === 'system' && media.matches);
      root.classList.toggle('dark', isDark);
    };

    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [theme]);

  const renderActiveView = () => {
    switch (activeRoute) {
      case 'owner':
        return <OwnerDashboard />;
      case 'floor':
        return <FloorDashboard />;
      case 'waiter':
        return <WaiterDashboard />;
      case 'kitchen':
        return <KitchenDashboard />;
      case 'pos':
        return <CashierDashboard />;
      default:
        return <SharedModuleView route={activeRoute} />;
    }
  };

  return (
    <div className="min-h-screen flex bg-[#F8F8F8] dark:bg-[#0A0A0A] text-[#0A0A0A] dark:text-white transition-colors duration-150">
      <Sidebar />

      <div className="flex-1 flex flex-col min-w-0">
        <Header />

        {/* Mobile/Tablet Quick Switcher across the 5 Dashboards */}
        <div className="lg:hidden px-4 py-2.5 bg-white dark:bg-[#0A0A0A] border-b border-neutral-200 dark:border-neutral-800 overflow-x-auto flex items-center gap-1.5">
          {QUICK_DASHBOARD_TABS.map((tab) => (
            <button
              key={tab.route}
              onClick={() => setActiveRoute(tab.route)}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors',
                activeRoute === tab.route
                  ? 'bg-[#FF6B00] text-white'
                  : 'bg-neutral-100 dark:bg-[#111111] text-neutral-600 dark:text-neutral-300'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeRoute}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              {renderActiveView()}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <ToastContainer />
    </div>
  );
}
