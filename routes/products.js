const express = require('express');
const { query, param, validationResult } = require('express-validator');
const db = require('../db/database');

const router = express.Router();

function handleValidation(req, res) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({ error: 'Invalid request.', details: errors.array().map((e) => e.msg) });
    return false;
  }
  return true;
}

// List products - supports search + category filter (Perceived Usefulness /
// Performance Expectancy: fast, efficient product discovery).
router.get(
  '/',
  [
    query('search').optional().trim().escape(),
    query('category').optional().trim().escape(),
  ],
  (req, res) => {
    if (!handleValidation(req, res)) return;
    const { search, category } = req.query;

    let sql = 'SELECT * FROM products WHERE 1=1';
    const params = [];
    if (search) {
      sql += ' AND (name LIKE ? OR description LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }
    if (category) {
      sql += ' AND category = ?';
      params.push(category);
    }
    sql += ' ORDER BY id';

    const products = db.prepare(sql).all(...params);
    res.json({ products });
  }
);

router.get('/categories', (req, res) => {
  const rows = db.prepare('SELECT DISTINCT category FROM products ORDER BY category').all();
  res.json({ categories: rows.map((r) => r.category) });
});

router.get('/:id', [param('id').isInt()], (req, res) => {
  if (!handleValidation(req, res)) return;
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!product) return res.status(404).json({ error: 'Product not found.' });

  const reviews = db.prepare('SELECT * FROM reviews WHERE product_id = ? ORDER BY created_at DESC').all(product.id);
  res.json({ product, reviews });
});

module.exports = router;
