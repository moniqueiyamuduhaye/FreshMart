let products = [];
const cart = new Map();
const format = (value) => `RWF ${Number(value).toLocaleString()}`;

async function loadProducts() {
  const response = await fetch('/api/products');
  products = await response.json();
  document.getElementById('count').textContent = `${products.length} items`;
  renderProducts();
}

function renderProducts() {
  document.getElementById('products').innerHTML = products.map((product) => `
    <article class="product" data-id="${product.id}" tabindex="0">
      <span class="product-category">${product.category}</span>
      <h3>${product.name}</h3>
      <div class="product-meta"><strong class="product-price">${format(product.price)}</strong><span class="stock">${product.stock} in stock</span></div>
    </article>`).join('');
  document.queryAll = null;
  document.querySelectorAll('.product').forEach((item) => {
    item.addEventListener('click', () => addItem(Number(item.dataset.id)));
  });
}

function addItem(id) {
  const product = products.find((item) => item.id === id);
  if (!product) return;
  const current = cart.get(id) || 0;
  if (current >= product.stock) return showToast('No more stock available');
  cart.set(id, current + 1);
  renderCart();
}

function renderCart() {
  const container = document.getElementById('cartItems');
  if (cart.size === 0) {
    container.innerHTML = '<p class="empty">No items selected</p>';
  } else {
    container.innerHTML = [...cart.entries()].map(([id, quantity]) => {
      const product = products.find((item) => item.id === id);
      return `<div class="cart-line"><div class="cart-line-name">${product.name}<small>${format(product.price)} each</small></div><div class="qty"><button data-action="minus" data-id="${id}">−</button><span>${quantity}</span><button data-action="plus" data-id="${id}">+</button></div><strong class="cart-line-price">${format(product.price * quantity)}</strong></div>`;
    }).join('');
  }
  const total = [...cart.entries()].reduce((sum, [id, quantity]) => sum + Number(products.find((item) => item.id === id).price) * quantity, 0);
  document.getElementById('total').textContent = format(total);
  document.getElementById('checkout').disabled = cart.size === 0;
}

document.getElementById('cartItems').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-id]');
  if (!button) return;
  const id = Number(button.dataset.id);
  const quantity = cart.get(id) || 0;
  if (button.dataset.action === 'plus') addItem(id);
  else if (quantity <= 1) cart.delete(id); else cart.set(id, quantity - 1);
  renderCart();
});

document.getElementById('clear').addEventListener('click', () => { cart.clear(); renderCart(); });
document.getElementById('checkout').addEventListener('click', async () => {
  const items = [...cart.entries()].map(([productId, quantity]) => ({ productId, quantity }));
  const response = await fetch('/api/sales', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ branch:document.getElementById('branch').value, cashier:'Cashier 1', items }) });
  if (!response.ok) { const result = await response.json(); return showToast(result.error || 'Sale failed'); }
  cart.clear(); renderCart(); await loadProducts(); showToast('Sale completed successfully');
});
function showToast(message) { const toast=document.getElementById('toast'); toast.textContent=message; toast.classList.add('show'); setTimeout(() => toast.classList.remove('show'), 2600); }
loadProducts().catch(() => showToast('Could not connect to FreshMart'));
