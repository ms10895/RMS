import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb, withTransaction } from '../../db/client.ts';
import {
  getEnvAdminPasscode,
  recordAuditLog,
  requireAuth,
  requireRoles,
  verifyPassword,
  verifyTimingSafeText,
} from '../auth.ts';
import { recalculateOrderInvoice } from './ordersRoutes.ts';

export const posRouter = Router();

const PAYMENT_METHODS = ['CASH', 'CARD', 'BANK_TRANSFER', 'DIGITAL_WALLET'] as const;

const discountSchema = z.object({
  discountPercent: z.number().int().min(0).max(50),
});

const paymentSchema = z.object({
  splits: z
    .array(
      z.object({
        method: z.enum(PAYMENT_METHODS),
        amountRs: z.number().positive('Payment amount must be greater than zero'),
        reference: z.string().trim().max(100).optional(),
      })
    )
    .min(1, 'At least one payment tender is required'),
});

const voidRefundSchema = z.object({
  reason: z.string().trim().min(4, 'Enter a void/refund reason (min 4 characters)').max(200),
  refundMethod: z.enum(PAYMENT_METHODS).default('CASH'),
  managerEmail: z.string().trim().email().optional(),
  managerPassword: z.string().min(1).max(128).optional(),
});

const openCashSessionSchema = z.object({
  openingBalanceRs: z.number().min(0).max(10_000_000),
});

const cashPaidOutSchema = z.object({
  amountRs: z.number().positive('Amount must be positive').max(1_000_000),
  reason: z.string().trim().min(3, 'Enter a petty cash / payout reason').max(160),
});

const closeCashSessionSchema = z.object({
  actualClosingRs: z.number().min(0).max(50_000_000),
});

const toPaisa = (rupees: number) => Math.round(rupees * 100);
const fromPaisa = (paisa: number) => Math.round(paisa / 100);

function formatDisplayTime(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(value)) {
    return value;
  }
  const parsedMs = Date.parse(value.replace(' ', 'T') + 'Z');
  if (Number.isNaN(parsedMs)) return value;
  return new Date(parsedMs).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Karachi',
  });
}

export function loadPosSnapshot(branchId = 'br-gulberg') {
  const db = getDb();

  const paymentRows = db
    .prepare(
      `SELECT p.id, inv.invoice_number, o.order_number,
              COALESCE(
                rt.table_number,
                CASE o.order_type WHEN 'TAKEAWAY' THEN 'Takeaway' WHEN 'DELIVERY' THEN 'Delivery' ELSE 'Counter' END
              ) AS table_number,
              p.amount_paisa, p.method, p.reference, p.is_refund, u.name AS cashier_name, p.created_at
       FROM payments p
       JOIN invoices inv ON inv.id = p.invoice_id
       JOIN orders o ON o.id = p.order_id
       LEFT JOIN restaurant_tables rt ON rt.id = o.table_id
       JOIN users u ON u.id = p.cashier_id
       WHERE o.branch_id = ?
       ORDER BY p.created_at DESC, p.rowid DESC
       LIMIT 60`
    )
    .all(branchId) as {
      id: string;
      invoice_number: string;
      order_number: string;
      table_number: string;
      amount_paisa: number;
      method: string;
      reference: string | null;
      is_refund: number;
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
    isRefund: Boolean(p.is_refund),
    cashierName: p.cashier_name,
    timestamp: formatDisplayTime(p.created_at),
  }));

  const cashRow = db
    .prepare(
      `SELECT cs.id, cs.session_code, u.name AS cashier_name, cs.opened_at,
              cs.opening_balance_paisa, cs.cash_received_paisa,
              cs.cash_paid_out_paisa, cs.card_sales_paisa, cs.bank_transfer_paisa, cs.status
       FROM cash_sessions cs
       JOIN users u ON u.id = cs.cashier_id
       WHERE cs.branch_id = ? AND cs.status = 'OPEN'
       ORDER BY cs.opened_at DESC
       LIMIT 1`
    )
    .get(branchId) as
    | {
        id: string;
        session_code: string;
        cashier_name: string;
        opened_at: string;
        opening_balance_paisa: number;
        cash_received_paisa: number;
        cash_paid_out_paisa: number;
        card_sales_paisa: number;
        bank_transfer_paisa: number;
        status: string;
      }
    | undefined;

  const cashSession = cashRow
    ? {
        id: cashRow.id,
        sessionId: cashRow.session_code,
        cashierName: cashRow.cashier_name,
        openedAt: formatDisplayTime(cashRow.opened_at),
        openingBalanceRs: fromPaisa(cashRow.opening_balance_paisa),
        cashReceivedRs: fromPaisa(cashRow.cash_received_paisa),
        cashPaidOutRs: fromPaisa(cashRow.cash_paid_out_paisa),
        cardSalesRs: fromPaisa(cashRow.card_sales_paisa),
        bankTransferRs: fromPaisa(cashRow.bank_transfer_paisa),
        status: cashRow.status as 'OPEN' | 'CLOSED',
      }
    : null;

  return { payments, cashSession };
}

posRouter.use(requireAuth);

posRouter.get('/pos', (req, res) => {
  try {
    res.json(loadPosSnapshot(req.authUser?.branchId ?? 'br-gulberg'));
  } catch (error) {
    console.error('Load POS error:', error);
    res.status(500).json({ error: 'Unable to load POS session data.' });
  }
});

posRouter.patch(
  '/pos/orders/:id/discount',
  requireRoles('OWNER', 'ADMIN', 'MANAGER', 'CASHIER'),
  (req, res) => {
    const parsed = discountSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Discount must be between 0% and 50%.',
      });
      return;
    }

    const actor = req.authUser!;
    const discountPct = parsed.data.discountPercent;

    try {
      const info = withTransaction((tx) => {
        const order = tx
          .prepare(
            `SELECT id, order_number, status, table_id, paid_paisa
             FROM orders
             WHERE id = ? AND branch_id = ? AND deleted_at IS NULL`
          )
          .get(req.params.id, actor.branchId) as
          | {
              id: string;
              order_number: string;
              status: string;
              table_id: string | null;
              paid_paisa: number;
            }
          | undefined;

        if (!order) throw new Error('NOT_FOUND');
        if (order.status === 'PAID' || order.status === 'VOIDED') {
          throw new Error('LOCKED_STATUS');
        }

        tx.prepare(
          `UPDATE orders SET discount_bps = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(discountPct * 100, order.id);

        recalculateOrderInvoice(tx, order.id);

        const inv = tx
          .prepare(`SELECT grand_total_paisa FROM invoices WHERE order_id = ?`)
          .get(order.id) as { grand_total_paisa: number } | undefined;

        if (inv && order.paid_paisa > 0 && order.paid_paisa >= inv.grand_total_paisa) {
          tx.prepare(
            `UPDATE orders SET status = 'PAID', updated_at = datetime('now') WHERE id = ?`
          ).run(order.id);
          if (order.table_id) {
            tx.prepare(
              `UPDATE restaurant_tables
               SET status = 'CLEANING', guest_count = 0, active_order_id = NULL, seated_at = 'Paid just now', updated_at = datetime('now')
               WHERE id = ? AND active_order_id = ?`
            ).run(order.table_id, order.id);
          }
        }

        return order;
      });

      recordAuditLog({
        branchId: actor.branchId,
        actorId: actor.id,
        actorName: actor.name,
        action: 'APPLY_ORDER_DISCOUNT',
        entityType: 'Order',
        entityId: info.id,
        details: `Applied ${discountPct}% discount on ${info.order_number}`,
      });

      res.json({ ok: true, discountPercent: discountPct });
    } catch (error) {
      if (error instanceof Error && error.message === 'NOT_FOUND') {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (error instanceof Error && error.message === 'LOCKED_STATUS') {
        res.status(409).json({ error: 'Cannot modify discount on a settled or voided bill.' });
        return;
      }
      console.error('Apply discount error:', error);
      res.status(500).json({ error: 'Unable to apply discount.' });
    }
  }
);

posRouter.patch(
  '/pos/orders/:id/hold',
  requireRoles('OWNER', 'ADMIN', 'MANAGER', 'CASHIER'),
  (req, res) => {
    const actor = req.authUser!;

    try {
      const info = withTransaction((tx) => {
        const order = tx
          .prepare(
            `SELECT id, order_number, status
             FROM orders WHERE id = ? AND branch_id = ? AND deleted_at IS NULL`
          )
          .get(req.params.id, actor.branchId) as
          | { id: string; order_number: string; status: string }
          | undefined;

        if (!order) throw new Error('NOT_FOUND');
        if (order.status === 'PAID' || order.status === 'VOIDED') {
          throw new Error('LOCKED_STATUS');
        }

        const nextStatus = order.status === 'HELD' ? 'BILLING' : 'HELD';
        tx.prepare(`UPDATE orders SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(
          nextStatus,
          order.id
        );

        return { id: order.id, orderNumber: order.order_number, nextStatus };
      });

      recordAuditLog({
        branchId: actor.branchId,
        actorId: actor.id,
        actorName: actor.name,
        action: info.nextStatus === 'HELD' ? 'HOLD_ORDER_BILL' : 'RESUME_ORDER_BILL',
        entityType: 'Order',
        entityId: info.id,
        details: `${info.orderNumber} moved to ${info.nextStatus}`,
      });

      res.json({ ok: true, status: info.nextStatus });
    } catch (error) {
      if (error instanceof Error && error.message === 'NOT_FOUND') {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (error instanceof Error && error.message === 'LOCKED_STATUS') {
        res.status(409).json({ error: 'Settled or voided orders cannot be placed on hold.' });
        return;
      }
      console.error('Hold order error:', error);
      res.status(500).json({ error: 'Unable to update bill hold status.' });
    }
  }
);

posRouter.post(
  '/pos/orders/:id/payments',
  requireRoles('OWNER', 'ADMIN', 'MANAGER', 'CASHIER'),
  (req, res) => {
    const parsed = paymentSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid payment breakdown.',
      });
      return;
    }

    const actor = req.authUser!;
    const { splits } = parsed.data;

    try {
      const summary = withTransaction((tx) => {
        const order = tx
          .prepare(
            `SELECT id, order_number, table_id, status, paid_paisa
             FROM orders WHERE id = ? AND branch_id = ? AND deleted_at IS NULL`
          )
          .get(req.params.id, actor.branchId) as
          | {
              id: string;
              order_number: string;
              table_id: string | null;
              status: string;
              paid_paisa: number;
            }
          | undefined;

        if (!order) throw new Error('ORDER_NOT_FOUND');
        if (order.status === 'VOIDED') throw new Error('ORDER_VOIDED');
        if (order.status === 'PAID') throw new Error('ORDER_ALREADY_PAID');
        if (order.status === 'HELD') throw new Error('ORDER_HELD');

        recalculateOrderInvoice(tx, order.id);
        const invoice = tx
          .prepare(`SELECT id, invoice_number, grand_total_paisa FROM invoices WHERE order_id = ?`)
          .get(order.id) as
          | { id: string; invoice_number: string; grand_total_paisa: number }
          | undefined;

        if (!invoice) throw new Error('INVOICE_MISSING');

        const remainingPaisa = Math.max(0, invoice.grand_total_paisa - order.paid_paisa);
        if (remainingPaisa <= 0) throw new Error('ORDER_ALREADY_PAID');

        const requestedSplits = splits.map((sp) => ({
          method: sp.method,
          amountPaisa: toPaisa(sp.amountRs),
          reference: sp.reference || null,
        }));
        const totalRequestedPaisa = requestedSplits.reduce((s, sp) => s + sp.amountPaisa, 0);

        if (totalRequestedPaisa <= 0) throw new Error('ZERO_PAYMENT');
        if (totalRequestedPaisa > remainingPaisa + 100) {
          throw new Error('OVERPAYMENT');
        }

        const openCash = tx
          .prepare(
            `SELECT id FROM cash_sessions WHERE branch_id = ? AND status = 'OPEN' ORDER BY opened_at DESC LIMIT 1`
          )
          .get(actor.branchId) as { id: string } | undefined;

        const insertPayment = tx.prepare(
          `INSERT INTO payments (id, order_id, invoice_id, cash_session_id, cashier_id, amount_paisa, method, reference, is_refund)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`
        );

        let leftToApply = remainingPaisa;
        let cashAdded = 0;
        let cardAdded = 0;
        let bankAdded = 0;
        let appliedTotal = 0;

        for (const sp of requestedSplits) {
          if (leftToApply <= 0) break;
          const appliedPaisa = Math.min(sp.amountPaisa, leftToApply);
          if (appliedPaisa <= 0) continue;

          insertPayment.run(
            `pay-${crypto.randomUUID().slice(0, 8)}`,
            order.id,
            invoice.id,
            openCash?.id ?? null,
            actor.id,
            appliedPaisa,
            sp.method,
            sp.reference
          );

          appliedTotal += appliedPaisa;
          leftToApply -= appliedPaisa;

          if (sp.method === 'CASH') cashAdded += appliedPaisa;
          else if (sp.method === 'CARD') cardAdded += appliedPaisa;
          else bankAdded += appliedPaisa;
        }

        if (openCash) {
          tx.prepare(
            `UPDATE cash_sessions
             SET cash_received_paisa = cash_received_paisa + ?,
                 card_sales_paisa = card_sales_paisa + ?,
                 bank_transfer_paisa = bank_transfer_paisa + ?
             WHERE id = ?`
          ).run(cashAdded, cardAdded, bankAdded, openCash.id);
        }

        const newPaidPaisa = order.paid_paisa + appliedTotal;
        const fullyPaid = newPaidPaisa >= invoice.grand_total_paisa;
        const nextStatus = fullyPaid ? 'PAID' : 'BILLING';

        tx.prepare(
          `UPDATE orders SET paid_paisa = ?, status = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(newPaidPaisa, nextStatus, order.id);

        if (fullyPaid && order.table_id) {
          tx.prepare(
            `UPDATE restaurant_tables
             SET status = 'CLEANING', guest_count = 0, active_order_id = NULL, seated_at = 'Paid just now', updated_at = datetime('now')
             WHERE id = ? AND active_order_id = ?`
          ).run(order.table_id, order.id);
        }

        return {
          orderId: order.id,
          orderNumber: order.order_number,
          invoiceNumber: invoice.invoice_number,
          appliedRs: fromPaisa(appliedTotal),
          fullyPaid,
          status: nextStatus,
        };
      });

      recordAuditLog({
        branchId: actor.branchId,
        actorId: actor.id,
        actorName: actor.name,
        action: summary.fullyPaid ? 'SETTLE_ORDER_PAYMENT' : 'RECORD_PARTIAL_PAYMENT',
        entityType: 'Order',
        entityId: summary.orderId,
        details: `${summary.orderNumber} (${summary.invoiceNumber}) recorded Rs. ${summary.appliedRs} (${summary.status})`,
      });

      res.status(201).json(summary);
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === 'ORDER_NOT_FOUND') {
          res.status(404).json({ error: 'Order not found.' });
          return;
        }
        if (error.message === 'ORDER_VOIDED') {
          res.status(409).json({ error: 'Voided orders cannot accept payments.' });
          return;
        }
        if (error.message === 'ORDER_ALREADY_PAID') {
          res.status(409).json({ error: 'Order balance is already settled.' });
          return;
        }
        if (error.message === 'ORDER_HELD') {
          res.status(409).json({ error: 'Resume this held bill before recording payment.' });
          return;
        }
        if (error.message === 'OVERPAYMENT') {
          res.status(400).json({ error: 'Payment total exceeds the remaining balance due.' });
          return;
        }
      }
      console.error('POS payment error:', error);
      res.status(500).json({ error: 'Unable to record payment.' });
    }
  }
);

posRouter.post(
  '/pos/orders/:id/void-or-refund',
  requireRoles('OWNER', 'ADMIN', 'MANAGER', 'CASHIER'),
  (req, res) => {
    const parsed = voidRefundSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid void/refund request.',
      });
      return;
    }

    const actor = req.authUser!;
    const { reason, refundMethod, managerEmail, managerPassword } = parsed.data;
    const db = getDb();

    let authorizerName = actor.name;
    const isManagerialRole =
      actor.role === 'OWNER' || actor.role === 'ADMIN' || actor.role === 'MANAGER';

    if (!isManagerialRole) {
      if (!managerEmail || !managerPassword) {
        res.status(403).json({
          error: 'Manager, Admin, or Owner authorization credentials are required to void or refund.',
        });
        return;
      }

      const mgr = db
        .prepare(
          `SELECT u.id, u.name, u.password_hash, u.is_active, u.deleted_at, r.code AS role
           FROM users u
           JOIN roles r ON r.id = u.role_id
           WHERE lower(u.email) = ? AND u.branch_id = ?`
        )
        .get(managerEmail.toLowerCase(), actor.branchId) as
        | {
            id: string;
            name: string;
            password_hash: string;
            is_active: number;
            deleted_at: string | null;
            role: string;
          }
        | undefined;

      if (
        !mgr ||
        mgr.deleted_at ||
        !mgr.is_active ||
        (mgr.role !== 'OWNER' && mgr.role !== 'ADMIN' && mgr.role !== 'MANAGER')
      ) {
        res.status(403).json({ error: 'Authorizing account is not an active Manager/Admin/Owner.' });
        return;
      }

      const envPasscode = getEnvAdminPasscode();
      const isAdminOrOwner = mgr.role === 'OWNER' || mgr.role === 'ADMIN';
      const envOk =
        envPasscode !== null && isAdminOrOwner && verifyTimingSafeText(managerPassword, envPasscode);
      const pwOk = verifyPassword(managerPassword, mgr.password_hash);
      if (!envOk && !pwOk) {
        res.status(401).json({ error: 'Invalid manager authorization password.' });
        return;
      }
      authorizerName = `${mgr.name} (${mgr.role})`;
    }

    try {
      const summary = withTransaction((tx) => {
        const order = tx
          .prepare(
            `SELECT id, order_number, table_id, status, paid_paisa
             FROM orders WHERE id = ? AND branch_id = ? AND deleted_at IS NULL`
          )
          .get(req.params.id, actor.branchId) as
          | {
              id: string;
              order_number: string;
              table_id: string | null;
              status: string;
              paid_paisa: number;
            }
          | undefined;

        if (!order) throw new Error('ORDER_NOT_FOUND');
        if (order.status === 'VOIDED') throw new Error('ALREADY_VOIDED');

        const invoice = tx
          .prepare(`SELECT id FROM invoices WHERE order_id = ?`)
          .get(order.id) as { id: string } | undefined;

        let refundedPaisa = 0;
        if (order.paid_paisa > 0 && invoice) {
          refundedPaisa = order.paid_paisa;
          const openCash = tx
            .prepare(
              `SELECT id FROM cash_sessions WHERE branch_id = ? AND status = 'OPEN' ORDER BY opened_at DESC LIMIT 1`
            )
            .get(actor.branchId) as { id: string } | undefined;

          tx.prepare(
            `INSERT INTO payments (id, order_id, invoice_id, cash_session_id, cashier_id, amount_paisa, method, reference, is_refund)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
          ).run(
            `pay-${crypto.randomUUID().slice(0, 8)}`,
            order.id,
            invoice.id,
            openCash?.id ?? null,
            actor.id,
            refundedPaisa,
            refundMethod,
            `Refund: ${reason}`
          );

          if (openCash && refundMethod === 'CASH') {
            tx.prepare(
              `UPDATE cash_sessions
               SET cash_paid_out_paisa = cash_paid_out_paisa + ?
               WHERE id = ?`
            ).run(refundedPaisa, openCash.id);
          }
        }

        tx.prepare(
          `UPDATE orders SET status = 'VOIDED', paid_paisa = 0, updated_at = datetime('now') WHERE id = ?`
        ).run(order.id);

        if (order.table_id) {
          tx.prepare(
            `UPDATE restaurant_tables
             SET status = 'AVAILABLE', guest_count = 0, active_order_id = NULL, seated_at = NULL, updated_at = datetime('now')
             WHERE id = ? AND active_order_id = ?`
          ).run(order.table_id, order.id);
        }

        return {
          orderId: order.id,
          orderNumber: order.order_number,
          refundedRs: fromPaisa(refundedPaisa),
        };
      });

      recordAuditLog({
        branchId: actor.branchId,
        actorId: actor.id,
        actorName: actor.name,
        action: summary.refundedRs > 0 ? 'REFUND_AND_VOID_ORDER' : 'VOID_ORDER',
        entityType: 'Order',
        entityId: summary.orderId,
        details: `Voided ${summary.orderNumber}${summary.refundedRs > 0 ? ` (Refunded Rs. ${summary.refundedRs})` : ''} · Reason: ${reason} · Auth: ${authorizerName}`,
      });

      res.json({ ok: true, ...summary });
    } catch (error) {
      if (error instanceof Error && error.message === 'ORDER_NOT_FOUND') {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      if (error instanceof Error && error.message === 'ALREADY_VOIDED') {
        res.status(409).json({ error: 'Order has already been voided.' });
        return;
      }
      console.error('Void/refund error:', error);
      res.status(500).json({ error: 'Unable to process void or refund.' });
    }
  }
);

posRouter.post(
  '/pos/cash-session/open',
  requireRoles('OWNER', 'ADMIN', 'MANAGER', 'CASHIER'),
  (req, res) => {
    const parsed = openCashSessionSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid opening float amount.' });
      return;
    }

    const actor = req.authUser!;
    const openingPaisa = toPaisa(parsed.data.openingBalanceRs);

    try {
      const session = withTransaction((tx) => {
        const existingOpen = tx
          .prepare(`SELECT id FROM cash_sessions WHERE branch_id = ? AND status = 'OPEN' LIMIT 1`)
          .get(actor.branchId) as { id: string } | undefined;

        if (existingOpen) throw new Error('SESSION_ALREADY_OPEN');

        const d = new Date();
        const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
        const suffix = crypto.randomUUID().slice(0, 4).toUpperCase();
        const sessionCode = `CSH-${ymd}-${suffix}`;
        const id = `csh-${crypto.randomUUID().slice(0, 8)}`;

        tx.prepare(
          `INSERT INTO cash_sessions (id, branch_id, cashier_id, session_code, opening_balance_paisa, status)
           VALUES (?, ?, ?, ?, ?, 'OPEN')`
        ).run(id, actor.branchId, actor.id, sessionCode, openingPaisa);

        return { id, sessionCode };
      });

      recordAuditLog({
        branchId: actor.branchId,
        actorId: actor.id,
        actorName: actor.name,
        action: 'OPEN_CASH_SESSION',
        entityType: 'CashSession',
        entityId: session.id,
        details: `Opened shift drawer ${session.sessionCode} with float Rs. ${parsed.data.openingBalanceRs}`,
      });

      res.status(201).json(session);
    } catch (error) {
      if (error instanceof Error && error.message === 'SESSION_ALREADY_OPEN') {
        res.status(409).json({ error: 'A shift cash drawer is already open.' });
        return;
      }
      console.error('Open cash session error:', error);
      res.status(500).json({ error: 'Unable to open shift cash drawer.' });
    }
  }
);

posRouter.post(
  '/pos/cash-session/paid-out',
  requireRoles('OWNER', 'ADMIN', 'MANAGER', 'CASHIER'),
  (req, res) => {
    const parsed = cashPaidOutSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid cash paid-out details.',
      });
      return;
    }

    const actor = req.authUser!;
    const payoutPaisa = toPaisa(parsed.data.amountRs);

    try {
      const session = withTransaction((tx) => {
        const open = tx
          .prepare(
            `SELECT id, session_code FROM cash_sessions WHERE branch_id = ? AND status = 'OPEN' LIMIT 1`
          )
          .get(actor.branchId) as { id: string; session_code: string } | undefined;

        if (!open) throw new Error('NO_OPEN_SESSION');

        tx.prepare(
          `UPDATE cash_sessions
           SET cash_paid_out_paisa = cash_paid_out_paisa + ?
           WHERE id = ?`
        ).run(payoutPaisa, open.id);

        return open;
      });

      recordAuditLog({
        branchId: actor.branchId,
        actorId: actor.id,
        actorName: actor.name,
        action: 'CASH_DRAWER_PAID_OUT',
        entityType: 'CashSession',
        entityId: session.id,
        details: `${session.session_code}: Cash paid out Rs. ${parsed.data.amountRs} (${parsed.data.reason})`,
      });

      res.json({ ok: true });
    } catch (error) {
      if (error instanceof Error && error.message === 'NO_OPEN_SESSION') {
        res.status(409).json({ error: 'No open cash drawer session found.' });
        return;
      }
      console.error('Cash paid out error:', error);
      res.status(500).json({ error: 'Unable to record cash payout.' });
    }
  }
);

posRouter.post(
  '/pos/cash-session/close',
  requireRoles('OWNER', 'ADMIN', 'MANAGER', 'CASHIER'),
  (req, res) => {
    const parsed = closeCashSessionSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter actual counted closing cash.' });
      return;
    }

    const actor = req.authUser!;
    const actualPaisa = toPaisa(parsed.data.actualClosingRs);

    try {
      const summary = withTransaction((tx) => {
        const open = tx
          .prepare(
            `SELECT id, session_code, opening_balance_paisa, cash_received_paisa, cash_paid_out_paisa
             FROM cash_sessions WHERE branch_id = ? AND status = 'OPEN' LIMIT 1`
          )
          .get(actor.branchId) as
          | {
              id: string;
              session_code: string;
              opening_balance_paisa: number;
              cash_received_paisa: number;
              cash_paid_out_paisa: number;
            }
          | undefined;

        if (!open) throw new Error('NO_OPEN_SESSION');

        const expectedPaisa =
          open.opening_balance_paisa + open.cash_received_paisa - open.cash_paid_out_paisa;
        const variancePaisa = actualPaisa - expectedPaisa;

        tx.prepare(
          `UPDATE cash_sessions
           SET actual_closing_paisa = ?, status = 'CLOSED', closed_at = datetime('now')
           WHERE id = ?`
        ).run(actualPaisa, open.id);

        return {
          id: open.id,
          sessionCode: open.session_code,
          expectedRs: fromPaisa(expectedPaisa),
          actualRs: fromPaisa(actualPaisa),
          varianceRs: fromPaisa(variancePaisa),
        };
      });

      recordAuditLog({
        branchId: actor.branchId,
        actorId: actor.id,
        actorName: actor.name,
        action: 'CLOSE_CASH_SESSION',
        entityType: 'CashSession',
        entityId: summary.id,
        details: `Closed ${summary.sessionCode}: Expected Rs. ${summary.expectedRs}, Counted Rs. ${summary.actualRs} (Variance Rs. ${summary.varianceRs})`,
      });

      res.json(summary);
    } catch (error) {
      if (error instanceof Error && error.message === 'NO_OPEN_SESSION') {
        res.status(409).json({ error: 'No open shift cash drawer to close.' });
        return;
      }
      console.error('Close cash session error:', error);
      res.status(500).json({ error: 'Unable to close shift cash drawer.' });
    }
  }
);
