const express = require('express');
const { body, param, validationResult } = require('express-validator');
const db = require('../db/database');
const { requireAuth } = require('../middleware/auth');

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

function getCart(userId) {
  return db
    .prepare(
      `SELECT ci.id, ci.product_id, ci.quantity, p.name, p.price, p.image, p.stock
       FROM cart_items ci JOIN products p ON p.id = ci.product_id
       WHERE ci.user_id = ? ORDER BY ci.id`
    )
    .all(userId);
}

router.get('/', (req, res) => {
  const items = getCart(req.user.id);
  const total = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  res.json({ items, total: Number(total.toFixed(2)) });
});

router.post('/', [body('productId').isInt(), body('quantity').optional().isInt({ min: 1, max: 50 })], (req, res) => {
  if (!handleValidation(req, res)) return;
  const { productId } = req.body;
  const quantity = req.body.quantity || 1;

  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  if (!product) return res.status(404).json({ error: 'Product not found.' });
  if (product.stock < quantity) return res.status(400).json({ error: 'Not enough stock available.' });

  const existing = db.prepare('SELECT * FROM cart_items WHERE user_id = ? AND product_id = ?').get(req.user.id, productId);
  if (existing) {
    db.prepare('UPDATE cart_items SET quantity = quantity + ? WHERE id = ?').run(quantity, existing.id);
  } else {
    db.prepare('INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)').run(req.user.id, productId, quantity);
  }

  res.json({ ok: true, items: getCart(req.user.id) });
});

router.patch('/:id', [param('id').isInt(), body('quantity').isInt({ min: 1, max: 50 })], (req, res) => {
  if (!handleValidation(req, res)) return;
  const item = db.prepare('SELECT * FROM cart_items WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (!item) return res.status(404).json({ error: 'Cart item not found.' });

  db.prepare('UPDATE cart_items SET quantity = ? WHERE id = ?').run(req.body.quantity, item.id);
  res.json({ ok: true, items: getCart(req.user.id) });
});

router.delete('/:id', [param('id').isInt()], (req, res) => {
  if (!handleValidation(req, res)) return;
  db.prepare('DELETE FROM cart_items WHERE id = ? AND user_id = ?').run(req.params.id, req.user.id);
  res.json({ ok: true, items: getCart(req.user.id) });
});

module.exports = router;
