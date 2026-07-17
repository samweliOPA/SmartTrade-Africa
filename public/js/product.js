(async function () {
  renderNavbar('home');
  const id = new URLSearchParams(location.search).get('id');
  const root = document.getElementById('product-root');
  const reviewsRoot = document.getElementById('reviews-root');

  if (!id) {
    root.innerHTML = '<div class="empty-state">No product specified.</div>';
    return;
  }

  try {
    const { product, reviews } = await Api.get(`/products/${encodeURIComponent(id)}`);
    document.title = `${product.name} — SmartTrade Africa`;

    root.innerHTML = `
      <img src="${product.image}" alt="${escapeHtml(product.name)}" style="border-radius:14px; border:1px solid var(--border);" />
      <div>
        <span class="category-pill">${escapeHtml(product.category)}</span>
        <h1 class="mt-8">${escapeHtml(product.name)}</h1>
        <p class="muted">${escapeHtml(product.description)}</p>
        <div class="product-price" style="font-size:1.6rem;">${money(product.price)}</div>
        <p class="small muted">${product.stock > 0 ? product.stock + ' in stock' : 'Out of stock'}</p>
        <div class="flex" style="gap:10px; align-items:center; margin-top:16px;">
          <input type="number" id="qty-input" value="1" min="1" max="${Math.max(product.stock, 1)}" style="width:80px; padding:11px; border-radius:10px; background:var(--bg); border:1px solid var(--border); color:var(--text);" ${product.stock === 0 ? 'disabled' : ''} />
          <button class="btn btn-primary" id="add-to-cart-btn" ${product.stock === 0 ? 'disabled' : ''}>Add to Cart</button>
        </div>
        <p class="badge-lock mt-16">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="11" width="16" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
          Secure checkout · biometric-protected payment
        </p>
      </div>`;

    reviewsRoot.innerHTML = reviews.length
      ? reviews
          .map(
            (r) => `
        <div style="padding:12px 0; border-bottom:1px solid var(--border);">
          <div class="flex-between">
            <strong>${escapeHtml(r.user_name)}</strong>
            <span class="rating">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span>
          </div>
          <p class="muted small mt-8">${escapeHtml(r.comment)}</p>
        </div>`
          )
          .join('')
      : '<p class="muted">No reviews yet.</p>';

    document.getElementById('add-to-cart-btn')?.addEventListener('click', async () => {
      const quantity = parseInt(document.getElementById('qty-input').value, 10) || 1;
      try {
        await Api.post('/cart', { productId: product.id, quantity });
        toast(`${product.name} added to your cart.`, 'success', 'Added to cart');
        refreshCartBadge();
      } catch (err) {
        if (err.status === 401) {
          toast('Please log in to add items to your cart.', 'warning');
          setTimeout(() => (window.location.href = '/login.html'), 1200);
        } else {
          toast(err.message, 'error');
        }
      }
    });
  } catch (err) {
    root.innerHTML = '<div class="empty-state">Product not found.</div>';
  }
})();
