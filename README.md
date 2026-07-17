# SmartTrade Africa — Secure E-Commerce Platform

Course 428 (Trust Management in E-Commerce) — Assignment 2 group project.

Secure e-commerce web app with WebAuthn fingerprint/biometric login, a mock
Stripe-style payment gateway, Trusted Computing Platform (TCP) session
mechanisms, and visible trust-management features.

## Run it

```bash
npm install
npm run seed    # idempotent - only seeds if the DB is empty
npm start
```

Then open http://localhost:3000/index.html in Chrome, Edge, or Safari (for
full WebAuthn platform-authenticator support — Windows Hello / Touch ID /
Face ID / Android fingerprint).

## Test payment cards

| Card number         | Outcome              |
|----------------------|----------------------|
| 4242 4242 4242 4242 | Succeeds             |
| 4000 0000 0000 0002 | Declined             |
| 4000 0000 0000 9995 | Insufficient funds   |
| 5555 5555 5555 4444 | Succeeds (Mastercard)|

Any future expiry date and any 3–4 digit CVC are accepted.

## Project layout

```
server.js            Express app wiring
db/database.js        node:sqlite schema
db/seed.js             demo products/reviews + local SVG placeholder images
middleware/            security headers, CSRF, rate limiting, session/device auth
routes/                 auth, products, cart, payment, account APIs
utils/                  crypto, tokens, device trust, audit log, mock payment gateway
public/                 static frontend (HTML/CSS/vanilla JS)
report/                 project report (.docx)
```

## Security/trust notes for graders

- Passwords: bcrypt (cost 12). Refresh/reset/OTP tokens: SHA-256 hashed at
  rest. Biometric credentials: public key only, never a private key or
  biometric template.
- Card numbers never reach our backend — only a one-time payment token
  (see `utils/paymentGateway.js`).
- `.env` contains demo secrets for local coursework use only; replace with
  securely generated, non-committed secrets before any real deployment.
