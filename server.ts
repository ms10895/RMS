import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { getDb } from './db/client.ts';
import { runMigrations } from './db/migrate.ts';
import { getDatabaseStatus, seedDatabase } from './db/seed.ts';

const fromPaisa = (paisa: number) => Math.round(paisa / 100);

function buildBootstrapPayload() {
  const db = getDb();

  const tablesRows = db
    .prepare(
      `SELECT rt.id, rt.table_number, da.name AS area, rt.capacity, rt.guest_count, rt.status,
              u.name AS assigned_waiter, rt.active_order_id, rt.seated_at
       FROM restaurant_tables rt
       JOIN dining_areas da ON da.id = rt.dining_area_id
       LEFT JOIN users u ON u.id = rt.assigned_waiter_id
       WHERE rt.deleted_at IS NULL
       ORDER BY rt.id`
    )
    .all() as {
      id: string;
      table_number: string;
      area: string;
      capacity: number;
      guest_count: number;
      status: string;
      assigned_waiter: string | null;
      active_order_id: string | null;
      seated_at: string | null;
    }[];

  const reservationRows = db
    .prepare(
      `SELECT table_id, guest_name, guest_phone, party_size, reserved_time
       FROM reservations
       WHERE status = 'CONFIRMED'`
    )
    .all() as {
      table_id: string;
      guest_name: string;
      guest_phone: string;
      party_size: number;
      reserved_time: string;
    }[];

  const resMap = new Map(reservationRows.map((r) => [r.table_id, r]));

  const tables = tablesRows.map((t) => {
    const res = resMap.get(t.id);
    return {
      id: t.id,
      number: t.table_number,
      area: t.area,
      capacity: t.capacity,
      guestCount: t.guest_count,
      status: t.status,
      assignedWaiter: t.assigned_waiter ?? undefined,
      activeOrderId: t.active_order_id ?? undefined,
      seatedAt: t.seated_at ?? undefined,
      reservation: res
        ? {
            guestName: res.guest_name,
            phone: res.guest_phone,
            partySize: res.party_size,
            time: res.reserved_time,
          }
        : undefined,
    };
  });

  const productRows = db
    .prepare(
      `SELECT p.id, p.name, c.name AS category, p.station, p.price_paisa,
              p.description, p.image_url, p.is_available, p.prep_minutes
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.deleted_at IS NULL
       ORDER BY c.sort_order, p.id`
    )
    .all() as {
      id: string;
      name: string;
      category: string;
      station: string;
      price_paisa: number;
      description: string;
      image_url: string | null;
      is_available: number;
      prep_minutes: number;
    }[];

  const variantRows = db
    .prepare(
      `SELECT id, product_id, name, price_delta_paisa
       FROM product_variants
       ORDER BY sort_order`
    )
    .all() as {
      id: string;
      product_id: string;
      name: string;
      price_delta_paisa: number;
    }[];

  const menuItems = productRows.map((p) => {
    const variants = variantRows
      .filter((v) => v.product_id === p.id)
      .map((v) => ({
        id: v.id,
        name: v.name,
        priceDeltaRs: fromPaisa(v.price_delta_paisa),
      }));
    return {
      id: p.id,
      name: p.name,
      category: p.category,
      station: p.station,
      priceRs: fromPaisa(p.price_paisa),
      description: p.description,
      imageUrl: p.image_url ?? undefined,
      available: Boolean(p.is_available),
      prepMinutes: p.prep_minutes,
      variants: variants.length > 0 ? variants : undefined,
    };
  });

  const orderRows = db
    .prepare(
      `SELECT o.id, o.order_number, o.table_id, rt.table_number, o.order_type,
              o.guest_count, u.name AS waiter_name, o.customer_name,
              o.discount_bps, o.tax_bps, o.service_charge_bps, o.paid_paisa,
              o.status, o.created_at, inv.invoice_number
       FROM orders o
       LEFT JOIN restaurant_tables rt ON rt.id = o.table_id
       LEFT JOIN users u ON u.id = o.waiter_id
       LEFT JOIN invoices inv ON inv.order_id = o.id
       WHERE o.deleted_at IS NULL
       ORDER BY o.id DESC`
    )
    .all() as {
      id: string;
      order_number: string;
      table_id: string | null;
      table_number: string | null;
      order_type: string;
      guest_count: number;
      waiter_name: string | null;
      customer_name: string | null;
      discount_bps: number;
      tax_bps: number;
      service_charge_bps: number;
      paid_paisa: number;
      status: string;
      created_at: string;
      invoice_number: string | null;
    }[];

  const orderItemRows = db
    .prepare(
      `SELECT oi.id, oi.order_id, oi.product_id, oi.item_name, oi.variant_name,
              oi.station, oi.quantity, oi.unit_price_paisa, oi.notes, oi.status,
              kt.ticket_number
       FROM order_items oi
       LEFT JOIN kitchen_tickets kt ON kt.id = oi.kitchen_ticket_id`
    )
    .all() as {
      id: string;
      order_id: string;
      product_id: string;
      item_name: string;
      variant_name: string | null;
      station: string;
      quantity: number;
      unit_price_paisa: number;
      notes: string | null;
      status: string;
      ticket_number: string | null;
    }[];

  const modRows = db
    .prepare(`SELECT order_item_id, name, price_paisa FROM order_item_modifiers`)
    .all() as {
      order_item_id: string;
      name: string;
      price_paisa: number;
    }[];

  const orders = orderRows.map((o) => ({
    id: o.id,
    orderNumber: o.order_number,
    tableId: o.table_id ?? undefined,
    tableNumber: o.table_number ?? undefined,
    orderType: o.order_type,
    guestCount: o.guest_count,
    waiterName: o.waiter_name ?? 'Staff',
    customerName: o.customer_name ?? undefined,
    discountPercent: Math.round(o.discount_bps / 100),
    taxPercent: Math.round(o.tax_bps / 100),
    serviceChargePercent: Math.round(o.service_charge_bps / 100),
    paidAmountRs: fromPaisa(o.paid_paisa),
    status: o.status,
    createdAt: o.created_at,
    invoiceNumber: o.invoice_number ?? undefined,
    items: orderItemRows
      .filter((oi) => oi.order_id === o.id)
      .map((oi) => ({
        id: oi.id,
        menuItemId: oi.product_id,
        name: oi.item_name,
        station: oi.station,
        quantity: oi.quantity,
        unitPriceRs: fromPaisa(oi.unit_price_paisa),
        variantName: oi.variant_name ?? undefined,
        notes: oi.notes ?? undefined,
        status: oi.status,
        ticketNumber: oi.ticket_number ?? undefined,
        modifiers: modRows
          .filter((m) => m.order_item_id === oi.id)
          .map((m) => ({ name: m.name, priceRs: fromPaisa(m.price_paisa) })),
      })),
  }));

  const ticketRows = db
    .prepare(
      `SELECT kt.id, kt.ticket_number, kt.order_id, o.order_number,
              COALESCE(rt.table_number, o.order_type) AS table_number,
              o.order_type, COALESCE(u.name, 'Staff') AS waiter_name,
              kt.station, kt.status, kt.priority, kt.created_at, kt.elapsed_minutes
       FROM kitchen_tickets kt
       JOIN orders o ON o.id = kt.order_id
       LEFT JOIN restaurant_tables rt ON rt.id = o.table_id
       LEFT JOIN users u ON u.id = o.waiter_id
       ORDER BY kt.id`
    )
    .all() as {
      id: string;
      ticket_number: string;
      order_id: string;
      order_number: string;
      table_number: string;
      order_type: string;
      waiter_name: string;
      station: string;
      status: string;
      priority: string;
      created_at: string;
      elapsed_minutes: number;
    }[];

  const kitchenTickets = ticketRows
    .filter((kt) => kt.status !== 'SERVED')
    .map((kt) => {
      const items = orderItemRows
        .filter((oi) => oi.ticket_number === kt.ticket_number)
        .map((oi) => ({
          id: oi.id,
          name: oi.item_name,
          quantity: oi.quantity,
          variantName: oi.variant_name ?? undefined,
          modifiers: modRows
            .filter((m) => m.order_item_id === oi.id)
            .map((m) => m.name),
          notes: oi.notes ?? undefined,
          ready: oi.status === 'READY' || oi.status === 'SERVED',
          station: oi.station,
        }));

      return {
        id: kt.id,
        ticketNumber: kt.ticket_number,
        orderId: kt.order_id,
        orderNumber: kt.order_number,
        tableNumber: kt.table_number,
        orderType: kt.order_type,
        waiterName: kt.waiter_name,
        station: kt.station,
        status: kt.status,
        priority: kt.priority,
        createdAt: kt.created_at,
        elapsedMinutes: kt.elapsed_minutes,
        items,
      };
    });

  const paymentRows = db
    .prepare(
      `SELECT p.id, inv.invoice_number, o.order_number,
              COALESCE(rt.table_number, o.order_type) AS table_number,
              p.amount_paisa, p.method, p.reference, u.name AS cashier_name, p.created_at
       FROM payments p
       JOIN invoices inv ON inv.id = p.invoice_id
       JOIN orders o ON o.id = p.order_id
       LEFT JOIN restaurant_tables rt ON rt.id = o.table_id
       JOIN users u ON u.id = p.cashier_id
       ORDER BY p.id DESC`
    )
    .all() as {
      id: string;
      invoice_number: string;
      order_number: string;
      table_number: string;
      amount_paisa: number;
      method: string;
      reference: string | null;
      cashier_name: string;
      created_at: string;
    }[];

  const payments = paymentRows.map((p) => ({
    id: p.id,
    invoiceNumber: p.invoice_number,
    orderNumber: p.order_number,
    tableNumber: p.table_number,
    amountRs: fromPaisa(p.amount_paisa),
    method: p.method,
    reference: p.reference ?? undefined,
    cashierName: p.cashier_name,
    timestamp: p.created_at,
  }));

  const cashRow = db
    .prepare(
      `SELECT cs.session_code, u.name AS cashier_name, cs.opened_at,
              cs.opening_balance_paisa, cs.cash_received_paisa,
              cs.cash_paid_out_paisa, cs.card_sales_paisa, cs.bank_transfer_paisa
       FROM cash_sessions cs
       JOIN users u ON u.id = cs.cashier_id
       WHERE cs.status = 'OPEN'
       LIMIT 1`
    )
    .get() as
    | {
        session_code: string;
        cashier_name: string;
        opened_at: string;
        opening_balance_paisa: number;
        cash_received_paisa: number;
        cash_paid_out_paisa: number;
        card_sales_paisa: number;
        bank_transfer_paisa: number;
      }
    | undefined;

  const cashSession = cashRow
    ? {
        sessionId: cashRow.session_code,
        cashierName: cashRow.cashier_name,
        openedAt: cashRow.opened_at,
        openingBalanceRs: fromPaisa(cashRow.opening_balance_paisa),
        cashReceivedRs: fromPaisa(cashRow.cash_received_paisa),
        cashPaidOutRs: fromPaisa(cashRow.cash_paid_out_paisa),
        cardSalesRs: fromPaisa(cashRow.card_sales_paisa),
        bankTransferRs: fromPaisa(cashRow.bank_transfer_paisa),
      }
    : undefined;

  return {
    tables,
    menuItems,
    orders,
    kitchenTickets,
    payments,
    cashSession,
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

  app.get('/api/db/status', (_req, res) => {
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

  app.post('/api/db/seed', (req, res) => {
    const parsed = seedBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid seed request payload.' });
      return;
    }
    try {
      const status = seedDatabase({ reset: parsed.data.reset ?? false });
      res.json({ status });
    } catch (error) {
      console.error('DB seed error:', error);
      res.status(500).json({ error: 'Unable to seed local database.' });
    }
  });

  app.get('/api/bootstrap', (_req, res) => {
    try {
      res.json(buildBootstrapPayload());
    } catch (error) {
      console.error('Bootstrap query error:', error);
      res.status(500).json({ error: 'Unable to load restaurant data from local database.' });
    }
  });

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
