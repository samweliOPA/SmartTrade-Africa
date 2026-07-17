// Shared UI chrome: navbar injection, toast notifications, cart badge sync.
// Notifications double as one of the assignment's required "trust indicators"
// (authentication notifications / payment confirmation messages).

function money(amount) {
  return `TSh ${Math.round(Number(amount)).toLocaleString('en-US')}`;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str == null ? '' : String(str);
  return div.innerHTML;
}

function toast(message, type = 'info', title = '') {
  let root = document.getElementById('toast-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'toast-root';
    document.body.appendChild(root);
  }
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `${title ? `<strong>${escapeHtml(title)}</strong>` : ''}${escapeHtml(message)}`;
  root.appendChild(el);
  setTimeout(() => el.remove(), 5500);
}

const ICONS = {
  lock: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="11" width="16" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  fingerprint: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2a8 8 0 0 0-8 8c0 4 2 6 2 10M12 2a8 8 0 0 1 8 8c0 2-.3 3.5-1 5M12 6a4 4 0 0 0-4 4c0 4 2 6 3 9M12 6a4 4 0 0 1 4 4c0 1.5-.2 2.7-.6 3.8M12 10c0 3 1 5 1.5 7"/></svg>',
  shield: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z"/></svg>',
  card: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>',
};

async function refreshCartBadge() {
  const badge = document.getElementById('cart-badge');
  if (!badge) return;
  try {
    const { items } = await Api.get('/cart');
    const count = items.reduce((s, i) => s + i.quantity, 0);
    badge.textContent = count;
    badge.style.display = count > 0 ? 'flex' : 'none';
  } catch {
    badge.style.display = 'none';
  }
}

function renderNavbar(activePage) {
  const el = document.getElementById('navbar');
  if (!el) return;
  el.innerHTML = `
    <div class="navbar-inner">
      <a class="brand" href="/index.html">
        <span class="brand-mark">ST</span>
        SmartTrade <span class="muted" style="font-weight:600;">Africa</span>
      </a>
      <div class="nav-links">
        <a href="/index.html" class="${activePage === 'home' ? 'active' : ''}">Shop</a>
        <a href="/account.html" class="${activePage === 'account' ? 'active' : ''}">Account</a>
        <a href="/privacy.html" class="${activePage === 'privacy' ? 'active' : ''}">Privacy &amp; Trust</a>
      </div>
      <div class="nav-right">
        <a class="icon-btn" href="/cart.html" title="Cart">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/></svg>
          <span id="cart-badge" class="badge-count" style="display:none;">0</span>
        </a>
        <span id="nav-auth"></span>
      </div>
    </div>`;

  Api.get('/auth/me')
    .then(({ user }) => {
      document.getElementById('nav-auth').innerHTML = `<button class="btn btn-secondary" id="logout-btn">Log out</button>`;
      document.getElementById('logout-btn').onclick = async () => {
        await Api.post('/auth/logout');
        window.location.href = '/index.html';
      };
    })
    .catch(() => {
      document.getElementById('nav-auth').innerHTML = `<a class="btn btn-primary" href="/login.html">Log in</a>`;
    });

  refreshCartBadge();
}

document.addEventListener('DOMContentLoaded', () => {
  Api.get('/csrf-token').catch(() => {});
});
