import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { getDb } from './db/client.ts';
import { runMigrations } from './db/migrate.ts';
import { getDatabaseStatus, seedDatabase } from './db/seed.ts';
import { recordAuditLog, requireAuth, requireRoles } from './server/auth.ts';
import { authRouter } from './server/routes/authRoutes.ts';
import { financeRouter } from './server/routes/financeRoutes.ts';
import { loadFloorSnapshot, floorRouter } from './server/routes/floorRoutes.ts';
import { inventoryRouter } from './server/routes/inventoryRoutes.ts';
import { loadMenuCatalog, menuRouter } from './server/routes/menuRoutes.ts';
import { loadOrdersAndKitchenSnapshot, ordersRouter } from './server/routes/ordersRoutes.ts';
import { loadPosSnapshot, posRouter } from './server/routes/posRoutes.ts';
import { usersRouter } from './server/routes/usersRoutes.ts';

function buildBootstrapPayload() {
  const db = getDb();

  const floorSnap = loadFloorSnapshot('br-gulberg');
  const tables = floorSnap.tables;
  const diningAreas = floorSnap.diningAreas;
  const waiters = floorSnap.waiters;
  const reservations = floorSnap.reservations;

  const catalog = loadMenuCatalog('br-gulberg');
  const categories = catalog.categories;
  const menuItems = catalog.products;

  const ordersSnap = loadOrdersAndKitchenSnapshot('br-gulberg');
  const orders = ordersSnap.orders;
  const kitchenTickets = ordersSnap.kitchenTickets;

  const restaurantRow = db
    .prepare(
      `SELECT name, currency, locale, tax_bps, service_charge_bps, ntn, phone, address
       FROM restaurants WHERE id = 'rest-1'`
    )
    .get() as
    | {
        name: string;
        currency: string;
        locale: string;
        tax_bps: number;
        service_charge_bps: number;
        ntn: string | null;
        phone: string | null;
        address: string | null;
      }
    | undefined;

  const restaurantConfig = {
    name: restaurantRow?.name ?? 'Ember & Saffron Kitchen',
    currency: restaurantRow?.currency ?? 'PKR',
    locale: restaurantRow?.locale ?? 'en-PK',
    taxPercent: Math.round((restaurantRow?.tax_bps ?? 1600) / 100),
    serviceChargePercent: Math.round((restaurantRow?.service_charge_bps ?? 500) / 100),
    ntn: restaurantRow?.ntn ?? 'NTN-4829103-7',
    phone: restaurantRow?.phone ?? '+92 42 3578 4410',
    address: restaurantRow?.address ?? '42-B MM Alam Road, Gulberg III, Lahore',
  };

  const posSnap = loadPosSnapshot('br-gulberg');

  const lowStockRows = db
    .prepare(
      `SELECT id, name, unit, current_stock, reorder_level
       FROM ingredients
       WHERE branch_id = 'br-gulberg' AND deleted_at IS NULL AND current_stock <= reorder_level
       ORDER BY (current_stock / MAX(0.01, reorder_level)) ASC`
    )
    .all() as {
      id: string;
      name: string;
      unit: string;
      current_stock: number;
      reorder_level: number;
    }[];

  return {
    restaurantConfig,
    tables,
    diningAreas,
    waiters,
    reservations,
    categories,
    menuItems,
    orders,
    kitchenTickets,
    payments: posSnap.payments,
    cashSession: posSnap.cashSession,
    lowStockItems: lowStockRows.map((row) => ({
      id: row.id,
      name: row.name,
      remaining: `${Math.round(row.current_stock * 1000) / 1000} ${row.unit}`,
      reorderAt: `${Math.round(row.reorder_level * 1000) / 1000} ${row.unit}`,
    })),
    status: getDatabaseStatus(),
  };
}

async function startServer() {
  // Run local SQLite migrations and initial idempotent seed
  runMigrations();
  seedDatabase({ reset: false });

  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, database: 'sqlite' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/menu', menuRouter);
  app.use('/api', floorRouter);
  app.use('/api', ordersRouter);
  app.use('/api', posRouter);
  app.use('/api', financeRouter);
  app.use('/api', inventoryRouter);
  app.use('/api', usersRouter);

  app.get('/api/db/status', requireAuth, requireRoles('OWNER', 'ADMIN'), (_req, res) => {
    try {
      res.json(getDatabaseStatus());
    } catch (error) {
      console.error('DB status error:', error);
      res.status(500).json({ error: 'Unable to read local database status.' });
    }
  });

  const seedBodySchema = z.object({
    reset: z.boolean().optional(),
  });

  app.post('/api/db/seed', requireAuth, requireRoles('OWNER', 'ADMIN'), (req, res) => {
    const parsed = seedBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid seed request payload.' });
      return;
    }
    try {
      const reset = parsed.data.reset ?? false;
      const status = seedDatabase({ reset });
      if (req.authUser) {
        recordAuditLog({
          branchId: req.authUser.branchId,
          actorId: req.authUser.id,
          actorName: req.authUser.name,
          action: reset ? 'RESET_AND_SEED_DATABASE' : 'VERIFY_SEED_DATABASE',
          entityType: 'Restaurant',
          entityId: 'rest-1',
          details: `Triggered local SQLite ${reset ? 'reset & re-seed' : 'verification'}.`,
        });
      }
      res.json({ status });
    } catch (error) {
      console.error('DB seed error:', error);
      res.status(500).json({ error: 'Unable to seed local database.' });
    }
  });

  app.get('/api/bootstrap', requireAuth, (_req, res) => {
    try {
      res.json(buildBootstrapPayload());
    } catch (error) {
      console.error('Bootstrap query error:', error);
      res.status(500).json({ error: 'Unable to load restaurant data from local database.' });
    }
  });

  const uploadsDir = path.resolve(process.cwd(), 'data', 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });
  app.use('/uploads', express.static(uploadsDir));

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`EmberPlate RMS server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
