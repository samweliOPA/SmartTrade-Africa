(async function () {
  renderNavbar('home');
  const root = document.getElementById('cart-root');

  async function load() {
    try {
      const { items, total } = await Api.get('/cart');
      if (items.length === 0) {
        root.innerHTML = `<div class="empty-state">Your cart is empty. <a class="btn btn-primary mt-16" href="/index.html">Browse products</a></div>`;
        return;
      }

      root.innerHTML = `
        <div class="card">
          <table>
            <thead><tr><th>Product</th><th>Price</th><th>Qty</th><th>Subtotal</th><th></th></tr></thead>
            <tbody>
              ${items
                .map(
                  (i) => `
                <tr data-id="${i.id}">
                  <td class="flex" style="align-items:center; gap:10px;">
                    <img src="${i.image}" style="width:44px; height:44px; object-fit:cover; border-radius:8px;" />
                    ${escapeHtml(i.name)}
                  </td>
                  <td>${money(i.price)}</td>
                  <td><input type="number" class="qty-input" value="${i.quantity}" min="1" max="${i.stock}" style="width:64px; padding:6px; border-radius:8px; background:var(--bg); border:1px solid var(--border); color:var(--text);" /></td>
                  <td>${money(i.price * i.quantity)}</td>
                  <td><button class="btn btn-ghost remove-btn">Remove</button></td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
          <div class="flex-between mt-24">
            <strong>Total: ${money(total)}</strong>
            <a class="btn btn-primary" href="/checkout.html">Proceed to Secure Checkout</a>
          </div>
        </div>`;

      root.querySelectorAll('.qty-input').forEach((input) => {
        input.addEventListener('change', async (e) => {
          const id = e.target.closest('tr').dataset.id;
          try {
            await Api.patch(`/cart/${id}`, { quantity: parseInt(e.target.value, 10) });
            refreshCartBadge();
            load();
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      });

      root.querySelectorAll('.remove-btn').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
          const id = e.target.closest('tr').dataset.id;
          await Api.delete(`/cart/${id}`);
          refreshCartBadge();
          load();
        });
      });
    } catch (err) {
      if (err.status === 401) {
        root.innerHTML = `<div class="empty-state">Please <a href="/login.html">log in</a> to view your cart.</div>`;
      } else {
        root.innerHTML = `<div class="empty-state">Could not load your cart.</div>`;
      }
    }
  }

  load();
})();
