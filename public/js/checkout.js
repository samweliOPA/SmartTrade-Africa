(async function () {
  renderNavbar();
  const root = document.getElementById('checkout-root');
  const steps = { 1: document.getElementById('step-1'), 2: document.getElementById('step-2'), 3: document.getElementById('step-3'), 4: document.getElementById('step-4') };

  let cart = null;
  let user = null;
  let hasBiometric = false;
  let paymentToken = null;

  function setStep(n) {
    Object.entries(steps).forEach(([k, el]) => {
      el.classList.remove('active', 'done');
      if (Number(k) < n) el.classList.add('done');
      if (Number(k) === n) el.classList.add('active');
    });
  }

  async function init() {
    try {
      const me = await Api.get('/auth/me');
      user = me.user;
    } catch {
      toast('Please log in to check out.', 'warning');
      return setTimeout(() => (window.location.href = '/login.html'), 900);
    }

    try {
      const { credentials } = await Api.get('/auth/webauthn/credentials');
      hasBiometric = credentials.length > 0;
    } catch {
      hasBiometric = false;
    }

    try {
      cart = await Api.get('/cart');
    } catch {
      cart = { items: [], total: 0 };
    }

    if (cart.items.length === 0) {
      root.innerHTML = `<div class="empty-state">Your cart is empty. <a class="btn btn-primary mt-16" href="/index.html">Browse products</a></div>`;
      return;
    }

    renderReview();
  }

  function renderReview() {
    setStep(1);
    root.innerHTML = `
      <h3 class="mt-0">Order Summary</h3>
      ${cart.items.map((i) => `<div class="flex-between small mt-8"><span>${escapeHtml(i.name)} × ${i.quantity}</span><span>${money(i.price * i.quantity)}</span></div>`).join('')}
      <div class="flex-between mt-16" style="border-top:1px solid var(--border); padding-top:12px;">
        <strong>Total</strong><strong>${money(cart.total)}</strong>
      </div>
      <p class="badge-lock mt-16">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="11" width="16" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
        Your data is transmitted over an encrypted, session-authenticated channel.
      </p>
      <button class="btn btn-primary btn-block mt-24" id="continue-btn">Continue to Payment</button>`;

    document.getElementById('continue-btn').addEventListener('click', renderPayment);
  }

  function renderPayment() {
    setStep(2);
    root.innerHTML = `
      <h3 class="mt-0">Payment Details</h3>
      <p class="small muted">Processed by our secure mock payment gateway — modeled on real commercial APIs (Stripe/Flutterwave test mode). Card numbers are validated and tokenized before your backend ever sees them.</p>
      <div class="card" style="background:var(--bg); font-size:0.78rem; margin-bottom:16px;">
        <strong>Test cards:</strong>
        <div>4242 4242 4242 4242 — succeeds</div>
        <div>4000 0000 0000 0002 — declined</div>
        <div>4000 0000 0000 9995 — insufficient funds</div>
      </div>
      <form id="payment-form">
        <div class="field">
          <label for="card-number">Card number</label>
          <input type="text" id="card-number" inputmode="numeric" maxlength="19" placeholder="4242 4242 4242 4242" required />
        </div>
        <div class="flex" style="gap:12px;">
          <div class="field" style="flex:1;">
            <label for="exp-month">Expiry month</label>
            <input type="number" id="exp-month" min="1" max="12" placeholder="MM" required />
          </div>
          <div class="field" style="flex:1;">
            <label for="exp-year">Expiry year</label>
            <input type="number" id="exp-year" min="2024" max="2100" placeholder="YYYY" required />
          </div>
          <div class="field" style="flex:1;">
            <label for="cvc">CVC</label>
            <input type="text" id="cvc" inputmode="numeric" maxlength="4" placeholder="123" required />
          </div>
        </div>
        <div id="payment-error" class="field-error" style="display:none;"></div>
        <button type="submit" class="btn btn-primary btn-block mt-16" id="pay-btn">Continue Securely</button>
        <button type="button" class="btn btn-ghost btn-block mt-8" id="back-btn">Back</button>
      </form>`;

    document.getElementById('back-btn').addEventListener('click', renderReview);
    document.getElementById('card-number').addEventListener('input', (e) => {
      e.target.value = e.target.value.replace(/\D/g, '').replace(/(.{4})/g, '$1 ').trim();
    });

    document.getElementById('payment-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errorBox = document.getElementById('payment-error');
      errorBox.style.display = 'none';
      const payBtn = document.getElementById('pay-btn');
      payBtn.disabled = true;
      payBtn.textContent = 'Tokenizing card…';

      try {
        const result = await Api.post('/payment/tokenize', {
          cardNumber: document.getElementById('card-number').value,
          expMonth: parseInt(document.getElementById('exp-month').value, 10),
          expYear: parseInt(document.getElementById('exp-year').value, 10),
          cvc: document.getElementById('cvc').value,
        });
        paymentToken = result.token;
        renderVerify();
      } catch (err) {
        errorBox.textContent = err.message;
        errorBox.style.display = 'block';
        payBtn.disabled = false;
        payBtn.textContent = 'Continue Securely';
      }
    });
  }

  function renderVerify() {
    setStep(3);

    if (hasBiometric) {
      root.innerHTML = `
        <h3 class="mt-0">Verify it's you</h3>
        <p class="muted small">As a final safeguard, confirm this payment with your fingerprint or Face ID.</p>
        <button class="biometric-btn" id="verify-bio-btn">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2a8 8 0 0 0-8 8c0 4 2 6 2 10M12 2a8 8 0 0 1 8 8c0 2-.3 3.5-1 5M12 6a4 4 0 0 0-4 4c0 4 2 6 3 9M12 6a4 4 0 0 1 4 4c0 1.5-.2 2.7-.6 3.8M12 10c0 3 1 5 1.5 7"/></svg>
          Confirm with Biometrics
        </button>
        <div id="verify-error" class="field-error mt-16" style="display:none;"></div>`;

      document.getElementById('verify-bio-btn').addEventListener('click', async () => {
        try {
          await loginWithBiometric(user.email);
          finalizeCheckout();
        } catch (err) {
          document.getElementById('verify-error').textContent = 'Biometric verification failed. Please try again.';
          document.getElementById('verify-error').style.display = 'block';
        }
      });
    } else if (user.mfaEnabled) {
      renderOtp();
    } else {
      finalizeCheckout();
    }
  }

  async function renderOtp() {
    root.innerHTML = `<p class="muted">Sending a one-time verification code…</p>`;
    try {
      const result = await Api.post('/payment/otp/request');
      root.innerHTML = `
        <h3 class="mt-0">Enter verification code</h3>
        <p class="muted small">A 6-digit code was sent to your registered contact method (multi-factor authentication).</p>
        <div class="card" style="background:var(--bg); font-size:0.8rem;">Sandbox note: no outbound SMS/email provider — code: <strong>${result.devOtp}</strong></div>
        <form id="otp-form" class="mt-16">
          <div class="field">
            <label for="otp-code">Verification code</label>
            <input type="text" id="otp-code" maxlength="6" inputmode="numeric" required />
          </div>
          <div id="otp-error" class="field-error" style="display:none;"></div>
          <button type="submit" class="btn btn-primary btn-block">Verify &amp; Pay</button>
        </form>`;

      document.getElementById('otp-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const errorBox = document.getElementById('otp-error');
        try {
          await Api.post('/payment/otp/verify', { code: document.getElementById('otp-code').value });
          finalizeCheckout();
        } catch (err) {
          errorBox.textContent = err.message;
          errorBox.style.display = 'block';
        }
      });
    } catch (err) {
      toast('Could not send verification code.', 'error');
    }
  }

  async function finalizeCheckout() {
    setStep(4);
    root.innerHTML = `<p class="muted">Processing your payment securely…</p>`;
    try {
      const result = await Api.post('/payment/checkout', { paymentToken });
      refreshCartBadge();
      root.innerHTML = `
        <div style="text-align:center;">
          <div style="font-size:2.4rem;">✅</div>
          <h3>Payment Successful</h3>
          <p class="muted">Transaction reference: <code>${escapeHtml(result.transactionRef)}</code></p>
          <p class="muted small">Charged to ${escapeHtml(result.brand)} ending in ${escapeHtml(result.last4)} — total ${money(result.total)}</p>
          <p class="badge-lock" style="justify-content:center;">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/></svg>
            Your card details were never stored on our servers.
          </p>
          <a class="btn btn-primary mt-16" href="/account.html">View Order History</a>
        </div>`;
      toast('Your order has been placed successfully.', 'success', 'Payment confirmed');
    } catch (err) {
      root.innerHTML = `
        <div style="text-align:center;">
          <div style="font-size:2.4rem;">❌</div>
          <h3>Payment Failed</h3>
          <p class="muted">${escapeHtml(err.message)}</p>
          <button class="btn btn-secondary mt-16" id="retry-btn">Try Again</button>
        </div>`;
      document.getElementById('retry-btn').addEventListener('click', renderPayment);
    }
  }

  init();
})();
