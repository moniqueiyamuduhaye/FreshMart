
const content = document.getElementById('pageContent');
const title = document.getElementById('pageTitle');
const subtitle = document.getElementById('pageSubtitle');

let currentPage = 'dashboard';
let products = [];
let customers = [];
let suppliers = [];
let cart = [];
let lastReceipt = null;

const pageInfo = {
  dashboard: ['Dashboard', 'Overview of your supermarket operations'],
  reports: ['Reports', 'Review sales and business performance'],
  pos: ['Point of Sale', 'Create and complete customer purchases'],
  inventory: ['Inventory', 'Manage products and stock levels'],
  orders: ['Supplier Orders', 'Create and receive supplier orders'],
  customers: ['Loyalty Customers', 'Manage customer records and loyalty points']
};

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || data.message || `Request failed: ${response.status}`);
  }

  return data;
}

function money(value) {
  return Number(value || 0).toLocaleString('en-RW', {
    style: 'currency',
    currency: 'RWF',
    maximumFractionDigits: 0
  });
}

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  })[char]);
}

function toast(message) {
  const element = document.getElementById('toast');
  if (!element) return;

  element.textContent = message;
  element.classList.add('show');
  setTimeout(() => element.classList.remove('show'), 3000);
}

function showError(error) {
  content.innerHTML = `<div class="alert">Error: ${escapeHTML(error.message)}</div>`;
}

function table(headers, rows) {
  return `
    <div class="table-wrap">
      <table>
        <thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead>
        <tbody>${rows || '<tr><td colspan="' + headers.length + '" class="empty">No records found.</td></tr>'}</tbody>
      </table>
    </div>`;
}

function stat(label, value, icon, note = '') {
  return `
    <div class="stat-card">
      <div class="stat-top"><span>${label}</span><span class="stat-icon">${icon}</span></div>
      <strong class="stat-value">${value}</strong>
      <div class="stat-note">${note}</div>
    </div>`;
}

function setPage(page) {
  if (!pageInfo[page]) return;

  currentPage = page;
  title.textContent = pageInfo[page][0];
  subtitle.textContent = pageInfo[page][1];

  document.querySelectorAll('.nav-item').forEach(button => {
    button.classList.toggle('active', button.dataset.page === page);
  });

  renderPage();
}

async function renderPage() {
  content.innerHTML = '<div class="loading">Loading...</div>';

  try {
    if (currentPage === 'dashboard') await renderDashboard();
    if (currentPage === 'reports') await renderReports();
    if (currentPage === 'pos') await renderPOS();
    if (currentPage === 'inventory') await renderInventory();
    if (currentPage === 'orders') await renderOrders();
    if (currentPage === 'customers') await renderCustomers();
  } catch (error) {
    showError(error);
  }
}

// DASHBOARD
async function renderDashboard() {
  const data = await api('/api/dashboard');
  const recent = data.recentSales || data.recent_sales || [];
  const lowStock = await api('/api/inventory/low-stock');

  const revenue = data.revenue ?? data.totalRevenue ?? 0;
  const transactions = data.transactions ?? data.transactionCount ?? 0;
  const average = data.averageBasket ?? data.average_basket ??
    (transactions ? Number(revenue) / Number(transactions) : 0);
  const lowCount = data.lowStock ?? data.lowStockCount ?? lowStock.length;

  content.innerHTML = `
    <div class="stats-grid">
      ${stat('Total Revenue Today', money(revenue), '↗', 'Sales recorded today')}
      ${stat('Transactions', transactions, '▣', 'Completed sales today')}
      ${stat('Average Basket', money(average), '◉', 'Average value per sale')}
      ${stat('Low Stock Alerts', lowCount, '⚠', 'Products requiring attention')}
    </div>

    <div class="content-grid">
      <section class="panel">
        <div class="panel-heading">
          <div><h2>Recent Transactions</h2><p>Latest supermarket sales</p></div>
          <button class="secondary-btn" data-action="go-reports">View reports</button>
        </div>
        ${table(
          ['Sale ID', 'Branch', 'Cashier', 'Total', 'Date'],
          recent.map(s => `<tr>
            <td>#${escapeHTML(s.id)}</td>
            <td>${escapeHTML(s.branch)}</td>
            <td>${escapeHTML(s.cashier)}</td>
            <td>${money(s.total)}</td>
            <td>${escapeHTML(s.created_at || s.createdAt || '')}</td>
          </tr>`).join('')
        )}
      </section>

      <section class="panel">
        <div class="panel-heading">
          <div><h2>Low Stock Products</h2><p>Stock level needs attention</p></div>
        </div>
        ${table(
          ['Product', 'Stock'],
          lowStock.map(p => `<tr>
            <td>${escapeHTML(p.name)}</td>
            <td><span class="status pending">${escapeHTML(p.stock)}</span></td>
          </tr>`).join('')
        )}
        <button class="secondary-btn" data-action="go-inventory">Manage inventory</button>
      </section>
    </div>`;
}

// REPORTS
async function renderReports(filters = {}) {
  const [daily, allSales] = await Promise.all([
    api('/api/reports/daily'),
    api('/api/reports/sales')
  ]);

  const allRecords = Array.isArray(allSales)
    ? allSales
    : (allSales.sales || []);

  const branches = [...new Set(allRecords.map(s => s.branch).filter(Boolean))];

  const params = new URLSearchParams();
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  if (filters.branch) params.set('branch', filters.branch);

  const query = params.toString();
  const result = query
    ? await api(`/api/reports/sales?${query}`)
    : allSales;

  const records = Array.isArray(result)
    ? result
    : (result.sales || []);

  const summary = result.summary || {};
  const revenue = summary.revenue ??
    records.reduce((sum, sale) => sum + Number(sale.total || 0), 0);
  const transactions = summary.transactions ?? records.length;
  const average = summary.average_basket ??
    (transactions ? Number(revenue) / Number(transactions) : 0);

  content.innerHTML = `
    <div class="stats-grid">
      ${stat('Revenue Today', money(daily.revenue), '↗')}
      ${stat('Transactions Today', daily.transactions || 0, '▣')}
      ${stat('Average Basket Today', money(daily.averageBasket ?? daily.average_basket), '◉')}
      ${stat('Filtered Revenue', money(revenue), '▤', 'Based on selected filters')}
    </div>

    <section class="panel">
      <div class="panel-heading">
        <div><h2>Sales Report Filters</h2><p>Filter sales by date and supermarket branch</p></div>
      </div>

      <form id="reportsFilter">
        <div class="form-grid">
          <div class="field">
            <label for="reportFrom">From Date</label>
            <input type="date" id="reportFrom" name="from"
              value="${escapeHTML(filters.from || '')}">
          </div>
          <div class="field">
            <label for="reportTo">To Date</label>
            <input type="date" id="reportTo" name="to"
              value="${escapeHTML(filters.to || '')}">
          </div>
          <div class="field">
            <label for="reportBranch">Branch</label>
            <select id="reportBranch" name="branch">
              <option value="">All branches</option>
              ${branches.map(branch => `
                <option value="${escapeHTML(branch)}"
                  ${filters.branch === branch ? 'selected' : ''}>
                  ${escapeHTML(branch)}
                </option>
              `).join('')}
            </select>
          </div>
        </div>
        <div class="form-actions">
          <button class="primary-btn" type="submit">Apply Filters</button>
          <button class="secondary-btn" type="button" data-action="reset-reports">Reset</button>
          <button class="secondary-btn" type="button" data-action="print-report">Print Report</button>
        </div>
      </form>
    </section>

    <section class="panel" id="salesReportPrint">
      <div class="panel-heading">
        <div>
          <h2>Sales History</h2>
          <p>Revenue: ${money(revenue)} | Transactions: ${transactions} | Average basket: ${money(average)}</p>
          <p>Branch: ${escapeHTML(filters.branch || 'All branches')} |
             Period: ${escapeHTML(filters.from || 'Beginning')} to ${escapeHTML(filters.to || 'Today')}</p>
        </div>
      </div>
      ${table(
        ['Sale ID', 'Branch', 'Cashier', 'Total', 'Date'],
        records.map(s => `<tr>
          <td>#${escapeHTML(s.id)}</td>
          <td>${escapeHTML(s.branch)}</td>
          <td>${escapeHTML(s.cashier)}</td>
          <td>${money(s.total)}</td>
          <td>${escapeHTML(s.created_at || '')}</td>
        </tr>`).join('')
      )}
    </section>`;
}

// POINT OF SALE
async function renderPOS() {
  products = await api('/api/products');
  customers = await api('/api/customers');

  content.innerHTML = `
    <div class="pos-layout">
      <section class="panel">
        <div class="panel-heading">
          <div><h2>Product Catalogue</h2><p>Select products to add to the cart</p></div>
        </div>
        <div class="toolbar">
          <input id="posSearch" placeholder="Search products...">
        </div>
        <div id="productGrid" class="product-grid"></div>
      </section>

      <section class="panel">
        <div class="panel-heading">
          <div><h2>Current Sale</h2><p>Review items before checkout</p></div>
        </div>
        <div class="field">
          <label for="posCustomer">Loyalty Customer (optional)</label>
          <select id="posCustomer">
            <option value="">Walk-in customer</option>
            ${customers.map(c => `
              <option value="${c.id}">
                ${escapeHTML(c.name)} - ${escapeHTML(c.phone)}
              </option>
            `).join('')}
          </select>
        </div>
        <div id="cartItems"></div>
        <div class="cart-total"><span>Total</span><span id="cartTotal">${money(0)}</span></div>
        <button class="primary-btn" style="width:100%" data-action="checkout">Complete Sale</button>
        <button class="secondary-btn" style="width:100%;margin-top:8px" data-action="clear-cart">Clear Cart</button>
        <button class="secondary-btn" style="width:100%;margin-top:8px" data-action="reprint-receipt">Reprint Receipt</button>
      </section>
    </div>`;

  renderProducts();
  renderCart();

  document.getElementById('posSearch').addEventListener('input', renderProducts);
}

function renderProducts() {
  const grid = document.getElementById('productGrid');
  if (!grid) return;

  const search = document.getElementById('posSearch').value.toLowerCase();

  grid.innerHTML = products
    .filter(p =>
      String(p.name).toLowerCase().includes(search) ||
      String(p.sku).toLowerCase().includes(search)
    )
    .map(p => `
      <div class="product-card">
        <small>${escapeHTML(p.category)} · ${escapeHTML(p.sku)}</small>
        <h3>${escapeHTML(p.name)}</h3>
        <span class="product-price">${money(p.price)}</span>
        <small>Stock: ${escapeHTML(p.stock)}</small>
        <button class="primary-btn" data-action="add-cart" data-id="${p.id}"
          ${Number(p.stock) <= 0 ? 'disabled' : ''}>Add to cart</button>
      </div>`).join('') || '<p class="empty">No products found.</p>';
}

function renderCart() {
  const area = document.getElementById('cartItems');
  if (!area) return;

  area.innerHTML = cart.map(item => `
    <div class="cart-line">
      <div>
        <strong>${escapeHTML(item.name)}</strong>
        <small>${money(item.price)} × ${item.quantity}</small>
      </div>
      <div>
        <button class="secondary-btn" data-action="decrease-cart" data-id="${item.id}">−</button>
        <strong>${money(item.price * item.quantity)}</strong>
        <button class="secondary-btn" data-action="increase-cart" data-id="${item.id}">+</button>
      </div>
    </div>`).join('') || '<div class="empty">Your cart is empty.</div>';

  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  document.getElementById('cartTotal').textContent = money(total);
}

// RECEIPT
function renderReceipt(receiptData) {
  const sale = receiptData.sale || receiptData;
  const items = sale.items || receiptData.items || [];

  const receiptId = sale.id || sale.saleId || receiptData.saleId || 'N/A';
  const customer = sale.customer || receiptData.customer || null;
  const pointsEarned = Number(
    sale.pointsEarned ?? receiptData.pointsEarned ?? 0
  );
  const pointsBalance = sale.pointsBalance ?? receiptData.pointsBalance;

  const receiptHTML = `
    <section class="panel receipt-panel" id="receiptPrint">
      <div class="receipt-content">
        <div class="receipt-header">
          <h2>FRESHMART SUPERMARKET</h2>
          <p>OFFICIAL SALES RECEIPT</p>
          <p>Thank you for shopping with us!</p>
        </div>

        <div class="receipt-details">
          <p><strong>Receipt No:</strong> #${escapeHTML(receiptId)}</p>
          <p><strong>Branch:</strong> ${escapeHTML(sale.branch || '')}</p>
          <p><strong>Cashier:</strong> ${escapeHTML(sale.cashier || '')}</p>
          <p><strong>Date:</strong> ${escapeHTML(sale.created_at || sale.createdAt || new Date().toLocaleString())}</p>
          <p><strong>Customer:</strong> ${escapeHTML(customer?.name || 'Walk-in customer')}</p>
        </div>

        ${table(
          ['Item', 'Qty', 'Unit Price', 'Total'],
          items.map(item => `
            <tr>
              <td>${escapeHTML(item.name || item.product_name || item.productName || '')}</td>
              <td>${escapeHTML(item.quantity)}</td>
              <td>${money(item.unit_price ?? item.unitPrice ?? 0)}</td>
              <td>${money(item.line_total ?? item.lineTotal ?? 0)}</td>
            </tr>
          `).join('')
        )}

        <div class="receipt-total">
          <strong>GRAND TOTAL</strong>
          <strong>${money(sale.total ?? receiptData.total)}</strong>
        </div>

        ${customer ? `
          <div class="receipt-loyalty">
            <p><strong>Loyalty Customer:</strong> ${escapeHTML(customer.name)}</p>
            <p><strong>Points Earned:</strong> ${pointsEarned}</p>
            ${pointsBalance !== undefined ? `
              <p><strong>New Points Balance:</strong> ${escapeHTML(pointsBalance)}</p>
            ` : ''}
          </div>
        ` : '<p class="receipt-loyalty">Register as a loyalty customer to earn points on future purchases.</p>'}

        <div class="receipt-footer">
          <p>Thank you for choosing FreshMart.</p>
          <p>Please visit us again!</p>
        </div>
      </div>

      <div class="form-actions receipt-actions">
        <button class="primary-btn" data-action="print-receipt">Print Receipt</button>
        <button class="secondary-btn" data-action="new-sale">New Sale</button>
      </div>
    </section>`;

  const oldReceipt = document.getElementById('receiptPrint');
  if (oldReceipt) oldReceipt.remove();

  // Receipt text is escaped with escapeHTML(); numeric values are formatted.
  // The receipt markup and table headers are fixed application templates.
  // nosemgrep: typescript.react.security.audit.react-unsanitized-method.react-unsanitized-method
  content.insertAdjacentHTML('beforeend', receiptHTML);
}

async function checkout() {
  if (!cart.length) {
    return toast('Add products to the cart first.');
  }

  const branch = document.getElementById('branch').value;
  const customerId = document.getElementById('posCustomer')?.value;

  const saleResult = await api('/api/sales', {
    method: 'POST',
    body: JSON.stringify({
      branch,
      cashier: 'Cashier 1',
      customerId: customerId ? Number(customerId) : null,
      items: cart.map(item => ({
        productId: item.id,
        quantity: item.quantity
      }))
    })
  });

  lastReceipt = saleResult;
  cart = [];

  toast('Sale completed successfully.');

  await renderPOS();

  if (lastReceipt) {
    renderReceipt(lastReceipt);
  }

  if (customerId) {
    const earned = saleResult.pointsEarned ??
      saleResult.sale?.pointsEarned ?? 0;
    toast(`Sale completed. ${earned} loyalty points earned.`);
  }
}

async function reprintReceipt() {
  const saleId = prompt('Enter the sale ID to reprint its receipt:');
  if (!saleId) return;

  if (!/^\d+$/.test(saleId.trim())) {
    return toast('Enter a valid numeric sale ID.');
  }

  const result = await api(`/api/sales/${Number(saleId)}`);
  lastReceipt = result;

  renderReceipt(result);
  toast('Receipt loaded. Select Print Receipt to print it.');
}

function printArea(elementId) {
  const element = document.getElementById(elementId);
  if (!element) return toast('Nothing to print.');

  document.querySelectorAll('.print-target').forEach(el => {
    el.classList.remove('print-target');
  });

  element.classList.add('print-target');
  document.body.classList.add('print-mode');

  window.onafterprint = () => {
    document.body.classList.remove('print-mode');
    element.classList.remove('print-target');
    window.onafterprint = null;
  };

  window.print();
}

// INVENTORY
async function renderInventory() {
  products = await api('/api/products');

  content.innerHTML = `
    <section class="panel">
      <div class="panel-heading">
        <div><h2>Add New Product</h2><p>Register a product in the catalogue</p></div>
      </div>
      <form id="productForm">
        <div class="form-grid">
          <div class="field"><label>SKU</label><input name="sku" required></div>
          <div class="field"><label>Product Name</label><input name="name" required></div>
          <div class="field"><label>Category</label><input name="category" required></div>
          <div class="field"><label>Price (RWF)</label><input name="price" type="number" min="0" step="1" required></div>
          <div class="field"><label>Initial Stock</label><input name="stock" type="number" min="0" required></div>
        </div>
        <div class="form-actions"><button class="primary-btn">Add Product</button></div>
      </form>
    </section>

    <section class="panel">
      <div class="panel-heading">
        <div><h2>Product Inventory</h2><p>Current product and stock records</p></div>
      </div>
      <div class="toolbar"><input id="inventorySearch" placeholder="Search inventory..."></div>
      <div id="inventoryTable"></div>
    </section>`;

  renderInventoryTable();
  document.getElementById('inventorySearch').addEventListener('input', renderInventoryTable);
}

function renderInventoryTable() {
  const search = document.getElementById('inventorySearch').value.toLowerCase();

  const rows = products.filter(p =>
    String(p.name).toLowerCase().includes(search) ||
    String(p.sku).toLowerCase().includes(search)
  ).map(p => `<tr>
    <td>${escapeHTML(p.sku)}</td>
    <td>${escapeHTML(p.name)}</td>
    <td>${escapeHTML(p.category)}</td>
    <td>${money(p.price)}</td>
    <td>${escapeHTML(p.stock)}</td>
    <td><button class="secondary-btn" data-action="adjust-stock" data-id="${p.id}">Update stock</button></td>
  </tr>`).join('');

  document.getElementById('inventoryTable').innerHTML =
    table(['SKU', 'Product', 'Category', 'Price', 'Stock', 'Action'], rows);
}

// SUPPLIER ORDERS
async function renderOrders() {
  const [orderData, supplierData, productData] = await Promise.all([
    api('/api/supplier-orders'),
    api('/api/suppliers'),
    api('/api/products')
  ]);

  suppliers = Array.isArray(supplierData) ? supplierData : supplierData.suppliers || [];
  products = Array.isArray(productData) ? productData : productData.products || [];
  const orders = Array.isArray(orderData) ? orderData : orderData.orders || [];

  content.innerHTML = `
    <div class="content-grid">
      <section class="panel">
        <div class="panel-heading">
          <div><h2>Add Supplier</h2><p>Register a supplier</p></div>
        </div>
        <form id="supplierForm">
          <div class="field"><label>Supplier Name</label><input name="name" required></div>
          <div class="field"><label>Phone</label><input name="phone"></div>
          <div class="field"><label>Email</label><input name="email" type="email"></div>
          <div class="field"><label>Address</label><input name="address"></div>
          <div class="form-actions"><button class="primary-btn">Save Supplier</button></div>
        </form>
      </section>

      <section class="panel">
        <div class="panel-heading">
          <div><h2>Create Supplier Order</h2><p>Order products for your inventory</p></div>
        </div>
        <form id="orderForm">
          <div class="field"><label>Supplier</label>
            <select name="supplierId" required>
              <option value="">Choose supplier</option>
              ${suppliers.map(s => `<option value="${s.id}">${escapeHTML(s.name)}</option>`).join('')}
            </select>
          </div>
          <div class="field"><label>Product</label>
            <select name="productId" required>
              <option value="">Choose product</option>
              ${products.map(p => `<option value="${p.id}">${escapeHTML(p.name)}</option>`).join('')}
            </select>
          </div>
          <div class="field"><label>Quantity</label><input name="quantity" type="number" min="1" required></div>
          <div class="field"><label>Unit Cost (RWF)</label><input name="unitCost" type="number" min="0" step="1" required></div>
          <div class="form-actions"><button class="primary-btn">Create Order</button></div>
        </form>
      </section>
    </div>

    <section class="panel">
      <div class="panel-heading">
        <div><h2>Supplier Orders</h2><p>Track and receive orders</p></div>
      </div>
      ${table(
        ['Order ID', 'Supplier', 'Total', 'Status', 'Date', 'Action'],
        orders.map(o => `<tr>
          <td>#${o.id}</td>
          <td>${escapeHTML(o.supplier_name || o.supplier || '')}</td>
          <td>${money(o.total)}</td>
          <td><span class="status ${o.status === 'Pending' ? 'pending' : ''}">${escapeHTML(o.status)}</span></td>
          <td>${escapeHTML(o.created_at || '')}</td>
          <td>${o.status === 'Pending'
            ? `<button class="primary-btn" data-action="receive-order" data-id="${o.id}">Receive</button>`
            : '—'}</td>
        </tr>`).join('')
      )}
    </section>`;
}

// LOYALTY CUSTOMERS
async function renderCustomers() {
  const result = await api('/api/customers');
  customers = Array.isArray(result) ? result : result.customers || [];

  content.innerHTML = `
    <section class="panel">
      <div class="panel-heading">
        <div><h2>Register Customer</h2><p>Add a loyalty customer</p></div>
      </div>
      <form id="customerForm">
        <div class="form-grid">
          <div class="field"><label>Full Name</label><input name="name" required></div>
          <div class="field"><label>Phone Number</label><input name="phone" required></div>
          <div class="field"><label>Email</label><input name="email" type="email"></div>
        </div>
        <div class="form-actions"><button class="primary-btn">Register Customer</button></div>
      </form>
    </section>

    <section class="panel">
      <div class="panel-heading">
        <div><h2>Loyalty Customer Directory</h2><p>Customer contact details and points</p></div>
      </div>
      ${table(
        ['Customer', 'Phone', 'Email', 'Points', 'Action'],
        customers.map(c => `<tr>
          <td>${escapeHTML(c.name)}</td>
          <td>${escapeHTML(c.phone)}</td>
          <td>${escapeHTML(c.email || '—')}</td>
          <td><strong>${c.points || 0}</strong></td>
          <td><button class="secondary-btn" data-action="update-points" data-id="${c.id}">Update points</button></td>
        </tr>`).join('')
      )}
    </section>`;
}

// NAVIGATION
document.querySelectorAll('.nav-item').forEach(button => {
  button.addEventListener('click', () => setPage(button.dataset.page));
});

// BUTTON ACTIONS
content.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;

  const action = button.dataset.action;
  const id = Number(button.dataset.id);

  try {
    if (action === 'go-reports') return setPage('reports');
    if (action === 'go-inventory') return setPage('inventory');

    if (action === 'add-cart') {
      const product = products.find(p => Number(p.id) === id);
      if (!product) return;

      const existing = cart.find(item => item.id === id);

      if (existing) {
        if (existing.quantity >= Number(product.stock)) {
          return toast('Not enough stock.');
        }
        existing.quantity++;
      } else {
        cart.push({
          id,
          name: product.name,
          price: Number(product.price),
          quantity: 1
        });
      }

      renderCart();
    }

    if (action === 'increase-cart') {
      const item = cart.find(p => p.id === id);
      const product = products.find(p => Number(p.id) === id);

      if (item && product && item.quantity < Number(product.stock)) {
        item.quantity++;
      } else {
        toast('Not enough stock.');
      }

      renderCart();
    }

    if (action === 'decrease-cart') {
      const item = cart.find(p => p.id === id);

      if (item) {
        item.quantity--;
        if (item.quantity <= 0) {
          cart = cart.filter(p => p.id !== id);
        }
      }

      renderCart();
    }

    if (action === 'clear-cart') {
      cart = [];
      renderCart();
    }

    if (action === 'checkout') {
      button.disabled = true;
      button.textContent = 'Processing...';

      try {
        await checkout();
      } finally {
        button.disabled = false;
        button.textContent = 'Complete Sale';
      }
    }

    if (action === 'print-receipt') {
      printArea('receiptPrint');
    }

    if (action === 'reprint-receipt') {
      await reprintReceipt();
    }

    if (action === 'new-sale') {
      lastReceipt = null;
      cart = [];
      await renderPOS();
      toast('Ready for a new sale.');
    }

    if (action === 'print-report') {
      printArea('salesReportPrint');
    }

    if (action === 'reset-reports') {
      await renderReports();
    }

    if (action === 'adjust-stock') {
      const product = products.find(p => Number(p.id) === id);
      if (!product) return;

      const newStock = prompt(
        `Enter the new stock quantity for ${product.name}:`,
        product.stock
      );

      if (newStock === null) return;

      if (!Number.isInteger(Number(newStock)) || Number(newStock) < 0) {
        return toast('Enter a valid non-negative stock quantity.');
      }

      await api(`/api/products/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stock: Number(newStock) })
      });

      toast('Stock updated.');
      await renderInventory();
    }

    if (action === 'receive-order') {
      if (!confirm('Confirm that this supplier order has been received?')) return;

      await api(`/api/supplier-orders/${id}/receive`, { method: 'PATCH' });
      toast('Order received. Inventory updated.');
      await renderOrders();
    }

    if (action === 'update-points') {
      const customer = customers.find(c => Number(c.id) === id);
      if (!customer) return;

      const points = prompt(
        `Enter the new loyalty points for ${customer.name}:`,
        customer.points
      );

      if (points === null) return;

      if (!Number.isInteger(Number(points)) || Number(points) < 0) {
        return toast('Enter a valid non-negative points value.');
      }

      await api(`/api/customers/${id}/points`, {
        method: 'PATCH',
        body: JSON.stringify({ points: Number(points) })
      });

      toast('Loyalty points updated.');
      await renderCustomers();
    }
  } catch (error) {
    toast(error.message);
  }
});

// FORM SUBMISSIONS
content.addEventListener('submit', async event => {
  event.preventDefault();

  const form = event.target;
  const values = Object.fromEntries(new FormData(form).entries());

  try {
    if (form.id === 'reportsFilter') {
      if (values.from && values.to && values.from > values.to) {
        return toast('The start date cannot be after the end date.');
      }

      await renderReports(values);
    }

    if (form.id === 'productForm') {
      await api('/api/products', {
        method: 'POST',
        body: JSON.stringify({
          ...values,
          price: Number(values.price),
          stock: Number(values.stock)
        })
      });

      toast('Product added successfully.');
      await renderInventory();
    }

    if (form.id === 'supplierForm') {
      await api('/api/suppliers', {
        method: 'POST',
        body: JSON.stringify(values)
      });

      toast('Supplier registered.');
      await renderOrders();
    }

    if (form.id === 'orderForm') {
      await api('/api/supplier-orders', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: Number(values.supplierId),
          items: [{
            productId: Number(values.productId),
            quantity: Number(values.quantity),
            unitCost: Number(values.unitCost)
          }]
        })
      });

      toast('Supplier order created.');
      await renderOrders();
    }

    if (form.id === 'customerForm') {
      await api('/api/customers', {
        method: 'POST',
        body: JSON.stringify(values)
      });

      toast('Customer registered.');
      await renderCustomers();
    }
  } catch (error) {
    toast(error.message);
  }
});

// INITIAL PAGE
setPage('dashboard');
