require('dotenv').config();
const express = require('express');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const path = require('path');

const { helmetMiddleware, apiLimiter, issueCsrfToken, verifyCsrf } = require('./middleware/security');
const { ensureDeviceId, attachUser } = require('./middleware/auth');

const authRoutes = require('./routes/auth');
const productRoutes = require('./routes/products');
const cartRoutes = require('./routes/cart');
const paymentRoutes = require('./routes/payment');
const accountRoutes = require('./routes/account');

require('./db/seed'); // idempotent - seeds only if empty

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(helmetMiddleware);
app.use(cors({ origin: process.env.ORIGIN || 'http://localhost:3000', credentials: true }));
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use(ensureDeviceId);
app.use(issueCsrfToken);
app.use(attachUser);
app.use('/api', apiLimiter);
app.use('/api', verifyCsrf);

app.get('/api/csrf-token', (req, res) => res.json({ csrfToken: req.csrfToken }));

app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/payment', paymentRoutes);
app.use('/api/account', accountRoutes);

app.use(express.static(path.join(__dirname, 'public')));

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// Central error handler - never leak stack traces or internals to the client.
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`SmartTrade Africa running at http://localhost:${PORT}`);
});
