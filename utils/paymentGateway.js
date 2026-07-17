// Mock Payment Gateway - modeled on real commercial payment APIs (Stripe /
// Flutterwave) test-mode flow, per the assignment's explicitly-allowed
// "Mock Payment Gateway API" option. It exists as an isolated module so our
// own backend NEVER sees a full card number: the (simulated) client "tokenizes"
// the card first and only ever sends the resulting opaque token to our /charge
// endpoint - the same separation of concerns PCI-DSS scoping relies on in
// real Stripe/Flutterwave integrations.
const crypto = require('crypto');

const tokenStore = new Map(); // token -> { last4, brand, expMonth, expYear, createdAt }

const TEST_CARDS = {
  '4242424242424242': { brand: 'Visa', outcome: 'success' },
  '4000000000000002': { brand: 'Visa', outcome: 'decline' },
  '4000000000009995': { brand: 'Visa', outcome: 'insufficient_funds' },
  '5555555555554444': { brand: 'Mastercard', outcome: 'success' },
};

function luhnValid(num) {
  let sum = 0;
  let alt = false;
  for (let i = num.length - 1; i >= 0; i--) {
    let n = parseInt(num[i], 10);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

// Step 1: "Tokenize" - simulates what Stripe.js / Elements does in the browser
// so raw PANs never transit through our own application server.
function tokenize({ cardNumber, expMonth, expYear, cvc }) {
  const digitsOnly = String(cardNumber).replace(/\s+/g, '');

  if (!/^\d{13,19}$/.test(digitsOnly) || !luhnValid(digitsOnly)) {
    return { error: 'card_invalid', message: 'The card number is invalid.' };
  }
  if (!/^\d{3,4}$/.test(String(cvc))) {
    return { error: 'cvc_invalid', message: 'The CVC code is invalid.' };
  }
  const now = new Date();
  const expiry = new Date(Number(expYear), Number(expMonth), 0);
  if (expiry < now) {
    return { error: 'card_expired', message: 'The card has expired.' };
  }

  const known = TEST_CARDS[digitsOnly];
  const token = 'tok_' + crypto.randomBytes(16).toString('hex');
  tokenStore.set(token, {
    last4: digitsOnly.slice(-4),
    brand: known ? known.brand : 'Unknown',
    outcome: known ? known.outcome : 'success',
    expMonth,
    expYear,
    createdAt: Date.now(),
    used: false,
  });
  return { token, last4: digitsOnly.slice(-4), brand: known ? known.brand : 'Card' };
}

// Step 2: "Charge" - our backend only ever handles the opaque token.
function charge({ token, amount, currency = 'USD' }) {
  const record = tokenStore.get(token);
  if (!record) {
    return { success: false, error: 'invalid_token', message: 'Payment token not recognized or expired.' };
  }
  if (record.used) {
    return { success: false, error: 'token_reused', message: 'This payment token has already been used.' };
  }
  record.used = true; // tokens are single-use, like real gateways

  const transactionRef = 'txn_' + crypto.randomBytes(10).toString('hex');

  if (record.outcome === 'decline') {
    return { success: false, error: 'card_declined', message: 'Your card was declined by the issuing bank.', transactionRef };
  }
  if (record.outcome === 'insufficient_funds') {
    return { success: false, error: 'insufficient_funds', message: 'Insufficient funds on this card.', transactionRef };
  }

  return {
    success: true,
    transactionRef,
    amount,
    currency,
    last4: record.last4,
    brand: record.brand,
    processedAt: Date.now(),
  };
}

module.exports = { tokenize, charge, TEST_CARDS };
