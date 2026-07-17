(async function () {
  renderNavbar('account');
  const root = document.getElementById('account-root');

  let profile, credentials, devices, currentDeviceId, events, orders;

  try {
    let devicesResp;
    [{ profile }, { credentials }, devicesResp, { events }, { orders }] = await Promise.all([
      Api.get('/account/profile'),
      Api.get('/auth/webauthn/credentials'),
      Api.get('/account/devices'),
      Api.get('/account/security-activity'),
      Api.get('/payment/orders'),
    ]);
    devices = devicesResp.devices;
    currentDeviceId = devicesResp.currentDeviceId;
  } catch (err) {
    root.innerHTML = `<div class="empty-state">Please <a href="/login.html">log in</a> to view your account.</div>`;
    return;
  }

  const EVENT_LABELS = {
    REGISTER: 'Account created',
    LOGIN_SUCCESS: 'Password login',
    LOGIN_FAILED: 'Failed login attempt',
    LOGIN_BLOCKED: 'Login blocked (account locked)',
    BIOMETRIC_ENROLLED: 'Biometric credential enrolled',
    BIOMETRIC_LOGIN_SUCCESS: 'Biometric login',
    BIOMETRIC_LOGIN_FAILED: 'Failed biometric login',
    PASSWORD_RESET_REQUESTED: 'Password reset requested',
    PASSWORD_RESET_COMPLETED: 'Password changed',
    OTP_REQUESTED: 'MFA code requested',
    PAYMENT_SUCCESS: 'Payment completed',
    PAYMENT_FAILED: 'Payment attempt failed',
  };

  function fmt(ts) {
    return new Date(ts).toLocaleString();
  }

  root.innerHTML = `
    <div class="card">
      <h3 class="mt-0">Profile</h3>
      <p><strong>${escapeHtml(profile.name)}</strong><br/><span class="muted">${escapeHtml(profile.email)}</span></p>
      <p class="small muted">Member since ${fmt(profile.memberSince)}</p>
      <label class="flex" style="align-items:center; gap:10px; margin-top:10px; cursor:pointer;">
        <input type="checkbox" id="mfa-toggle" ${profile.mfaEnabled ? 'checked' : ''} />
        Require a one-time code (MFA) at checkout when biometrics aren't available
      </label>
    </div>

    <div class="card">
      <div class="flex-between">
        <h3 class="mt-0">Biometric Credentials</h3>
        <button class="btn btn-secondary" id="enroll-btn">+ Add this device</button>
      </div>
      <p class="muted small">Fingerprint/Face ID credentials enrolled for passwordless, phishing-resistant sign-in.</p>
      <div id="credentials-list">
        ${
          credentials.length
            ? credentials
                .map(
                  (c) => `<div class="flex-between mt-8" data-cid="${c.id}"><span>${escapeHtml(c.device_name || 'Device')} <span class="muted small">— added ${fmt(c.created_at)}</span></span><button class="btn btn-ghost remove-cred-btn" data-id="${c.id}">Remove</button></div>`
                )
                .join('')
            : '<p class="muted small">No biometric credentials enrolled yet.</p>'
        }
      </div>
    </div>

    <div class="card">
      <h3 class="mt-0">Trusted Devices</h3>
      <p class="muted small">Devices recognized on your account, with a trust score that grows with repeated successful logins.</p>
      <table>
        <thead><tr><th>Device</th><th>Trust score</th><th>Last seen</th><th></th></tr></thead>
        <tbody>
          ${devices
            .map(
              (d) => `<tr>
                <td>${escapeHtml(d.user_agent || 'Unknown')} ${d.device_id === currentDeviceId ? '<span class="category-pill">This device</span>' : ''}</td>
                <td>${d.trust_score}/100</td>
                <td>${fmt(d.last_seen)}</td>
                <td><button class="btn btn-ghost remove-device-btn" data-id="${d.id}">Forget</button></td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>

    <div class="card">
      <h3 class="mt-0">Security Activity</h3>
      <p class="muted small">A transparent log of security-relevant events on your account — part of building trust through visibility.</p>
      <table>
        <thead><tr><th>Event</th><th>When</th></tr></thead>
        <tbody>
          ${events.map((e) => `<tr><td>${EVENT_LABELS[e.event_type] || e.event_type}</td><td>${fmt(e.created_at)}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>

    <div class="card">
      <h3 class="mt-0">Order History</h3>
      ${
        orders.length
          ? `<table><thead><tr><th>Order</th><th>Status</th><th>Total</th><th>Date</th></tr></thead><tbody>${orders
              .map(
                (o) =>
                  `<tr><td>#${o.id} <span class="muted small">(${escapeHtml(o.transaction_ref || '—')})</span></td><td>${o.status === 'paid' ? '<span style="color:var(--success);">Paid</span>' : '<span style="color:var(--danger);">Failed</span>'}</td><td>${money(o.total)}</td><td>${fmt(o.created_at)}</td></tr>`
              )
              .join('')}</tbody></table>`
          : '<p class="muted small">No orders yet.</p>'
      }
    </div>`;

  document.getElementById('mfa-toggle').addEventListener('change', async (e) => {
    try {
      await Api.patch('/account/mfa', { enabled: e.target.checked });
      toast(`Multi-factor authentication ${e.target.checked ? 'enabled' : 'disabled'}.`, 'success');
    } catch (err) {
      toast(err.message, 'error');
      e.target.checked = !e.target.checked;
    }
  });

  document.getElementById('enroll-btn').addEventListener('click', async () => {
    if (!(await biometricSupported())) {
      toast('This device does not support biometric authentication.', 'warning');
      return;
    }
    try {
      await enrollBiometric('Additional device');
      toast('Biometric credential enrolled for this device.', 'success');
      setTimeout(() => location.reload(), 700);
    } catch (err) {
      toast('Could not enroll biometric credential.', 'error');
    }
  });

  root.querySelectorAll('.remove-cred-btn').forEach((btn) =>
    btn.addEventListener('click', async (e) => {
      await Api.delete(`/auth/webauthn/credentials/${e.target.dataset.id}`);
      toast('Biometric credential removed.', 'success');
      setTimeout(() => location.reload(), 500);
    })
  );

  root.querySelectorAll('.remove-device-btn').forEach((btn) =>
    btn.addEventListener('click', async (e) => {
      await Api.delete(`/account/devices/${e.target.dataset.id}`);
      toast('Device removed from trusted list.', 'success');
      setTimeout(() => location.reload(), 500);
    })
  );
})();
