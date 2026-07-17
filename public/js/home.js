(async function () {
  renderNavbar('home');

  const grid = document.getElementById('product-grid');
  const searchInput = document.getElementById('search-input');
  const categorySelect = document.getElementById('category-select');

  Api.get('/products/categories').then(({ categories }) => {
    for (const c of categories) {
      const opt = document.createElement('option');
      opt.value = c;
      opt.textContent = c;
      categorySelect.appendChild(opt);
    }
  });

  function productCard(p) {
    const stars = '★'.repeat(Math.round(p.rating)) + '☆'.repeat(5 - Math.round(p.rating));
    return `
      <a class="product-card" href="/product.html?id=${p.id}">
        <img src="${p.image}" alt="${escapeHtml(p.name)}" loading="lazy" />
        <div class="body">
          <span class="category-pill">${escapeHtml(p.category)}</span>
          <h3>${escapeHtml(p.name)}</h3>
          <span class="rating">${stars} <span class="muted">(${p.rating.toFixed(1)})</span></span>
          <div class="flex-between mt-8">
            <span class="product-price">${money(p.price)}</span>
            <span class="small muted">${p.stock > 0 ? 'In stock' : 'Out of stock'}</span>
          </div>
        </div>
      </a>`;
  }

  async function loadProducts() {
    grid.innerHTML = Array.from({ length: 8 }).map(() => '<div class="skeleton" style="height:280px;"></div>').join('');
    const params = new URLSearchParams();
    if (searchInput.value) params.set('search', searchInput.value);
    if (categorySelect.value) params.set('category', categorySelect.value);

    try {
      const { products } = await Api.get('/products?' + params.toString());
      grid.innerHTML = products.length
        ? products.map(productCard).join('')
        : '<div class="empty-state">No products match your search.</div>';
    } catch (err) {
      grid.innerHTML = '<div class="empty-state">Could not load products right now.</div>';
    }
  }

  let debounceTimer;
  searchInput.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(loadProducts, 300);
  });
  categorySelect.addEventListener('change', loadProducts);

  loadProducts();
})();
