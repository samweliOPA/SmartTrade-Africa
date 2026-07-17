const express = require('express');
const crypto = require('crypto');
const { body, validationResult } = require('express-validator');
const db = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const { authLimiter } = require('../middleware/security');
const { sha256 } = require('../utils/crypto');
const gateway = require('../utils/paymentGateway');
const { logEvent } = require('../utils/audit');

const router = express.Router();
router.use(requireAuth);

function handleValidation(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({ error: 'Invalid request.', details: errors.array().map((e) => e.msg) });
    return false;
  }
  return true;
}

// Conceptually this endpoint represents the PAYMENT GATEWAY's own domain
// (e.g. js.stripe.com), not our application server - it is what turns a raw
// card into an opaque, single-use token so the merchant backend is never in
// the business of handling PANs. Kept in-process here only because this is a
// mock gateway for a coursework sandbox.
router.post(
  '/tokenize',
  authLimiter,
  [
    body('cardNumber').isString(),
    body('expMonth').isInt({ min: 1, max: 12 }),
    body('expYear').isInt({ min: 2024, max: 2100 }),
    body('cvc').isString(),
  ],
  (req, res) => {
    if (!handleValidation(req, res)) return;
    const result = gateway.tokenize(req.body);
    if (result.error) return res.status(400).json({ error: result.message });
    res.json(result);
  }
);

// Optional step-up MFA before checkout (assignment's "Optional multi-factor
// authentication"). Only triggered if the user has enabled it in Account settings.
router.post('/otp/request', authLimiter, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');

  db.prepare('INSERT INTO otp_codes (user_id, code_hash, purpose, expires_at, created_at) VALUES (?, ?, ?, ?, ?)').run(
    user.id,
    sha256(code),
    'checkout',
    Date.now() + 5 * 60 * 1000,
    Date.now()
  );
  logEvent({ userId: user.id, eventType: 'OTP_REQUESTED', ip: req.ip, deviceId: req.deviceId });

  // Simulated delivery: in production this would be sent via SMS/email/authenticator
  // app, never returned in the API response. Returned here only for demo purposes
  // since this sandbox has no outbound SMS/mail provider.
  res.json({ ok: true, devOtp: code, expiresInSeconds: 300 });
});

router.post('/otp/verify', authLimiter, [body('code').isLength({ min: 6, max: 6 })], (req, res) => {
  if (!handleValidation(req, res)) return;
  const otp = db
    .prepare('SELECT * FROM otp_codes WHERE user_id = ? AND purpose = ? AND used = 0 ORDER BY created_at DESC LIMIT 1')
    .get(req.user.id, 'checkout');

  if (!otp || otp.expires_at < Date.now() || otp.code_hash !== sha256(req.body.code)) {
    return res.status(400).json({ error: 'Invalid or expired verification code.' });
  }
  db.prepare('UPDATE otp_codes SET used = 1 WHERE id = ?').run(otp.id);
  res.json({ ok: true, verified: true });
});

// Checkout: our backend only ever receives the payment TOKEN, never raw card data.
router.post('/checkout', authLimiter, [body('paymentToken').isString()], async (req, res) => {
  if (!handleValidation(req, res)) return;

  const items = db
    .prepare(
      `SELECT ci.product_id, ci.quantity, p.name, p.price, p.stock
       FROM cart_items ci JOIN products p ON p.id = ci.product_id WHERE ci.user_id = ?`
    )
    .all(req.user.id);

  if (items.length === 0) return res.status(400).json({ error: 'Your cart is empty.' });

  for (const item of items) {
    if (item.quantity > item.stock) {
      return res.status(400).json({ error: `Insufficient stock for ${item.name}.` });
    }
  }

  const total = Number(items.reduce((sum, i) => sum + i.price * i.quantity, 0).toFixed(2));
  const chargeResult = gateway.charge({ token: req.body.paymentToken, amount: total, currency: 'TZS' });

  const orderResult = db
    .prepare(
      'INSERT INTO orders (user_id, total, status, payment_token, transaction_ref, card_last4, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .run(
      req.user.id,
      total,
      chargeResult.success ? 'paid' : 'failed',
      req.body.paymentToken,
      chargeResult.transactionRef || null,
      chargeResult.last4 || null,
      Date.now()
    );
  const orderId = Number(orderResult.lastInsertRowid);

  const insertItem = db.prepare('INSERT INTO order_items (order_id, product_id, product_name, quantity, price) VALUES (?, ?, ?, ?, ?)');
  for (const item of items) {
    insertItem.run(orderId, item.product_id, item.name, item.quantity, item.price);
  }

  if (chargeResult.success) {
    const decrementStock = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?');
    for (const item of items) decrementStock.run(item.quantity, item.product_id);
    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(req.user.id);

    logEvent({ userId: req.user.id, eventType: 'PAYMENT_SUCCESS', description: chargeResult.transactionRef, ip: req.ip, deviceId: req.deviceId });
    return res.json({
      success: true,
      orderId,
      transactionRef: chargeResult.transactionRef,
      total,
      last4: chargeResult.last4,
      brand: chargeResult.brand,
    });
  }

  logEvent({ userId: req.user.id, eventType: 'PAYMENT_FAILED', description: chargeResult.error, ip: req.ip, deviceId: req.deviceId });
  res.status(402).json({ success: false, error: chargeResult.message, orderId });
});

router.get('/orders', (req, res) => {
  const orders = db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC').all(req.user.id);
  const withItems = orders.map((o) => ({
    ...o,
    items: db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(o.id),
  }));
  res.json({ orders: withItems });
});

module.exports = router;
