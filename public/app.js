
const content = document.getElementById('pageContent');
const title = document.getElementById('pageTitle');
const subtitle = document.getElementById('pageSubtitle');

let currentPage = 'dashboard';
let currentUser = null;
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
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(
      data.error || data.message || `Request failed: ${response.status}`
    );
    error.status = response.status;
    throw error;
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

// AUTHENTICATION AND ROLE MANAGEMENT

function updateUserProfile() {
  const username = document.getElementById('loggedInUsername');
  const role = document.getElementById('loggedInRole');
  const avatar = document.getElementById('userAvatar');

  if (username) username.textContent = currentUser?.username || 'User';
  if (role) role.textContent = currentUser?.role || '';

  if (avatar) {
    avatar.textContent = currentUser?.username
      ? currentUser.username.charAt(0).toUpperCase()
      : 'U';
  }
}

function applyRolePermissions() {
  const isAdmin = currentUser?.role === 'admin';
  const cashierPages = ['dashboard', 'pos', 'customers'];

  document.querySelectorAll('.nav-item').forEach(button => {
    const page = button.dataset.page;
    button.hidden = !isAdmin && !cashierPages.includes(page);
  });

  const logoutButton = document.getElementById('logoutButton');
  if (logoutButton) logoutButton.hidden = false;

  updateUserProfile();
}

function renderLogin(errorMessage = '') {
  currentUser = null;
  cart = [];
  lastReceipt = null;

  document.querySelectorAll('.nav-item').forEach(button => {
    button.hidden = true;
    button.classList.remove('active');
  });

  const username = document.getElementById('loggedInUsername');
  const role = document.getElementById('loggedInRole');
  const avatar = document.getElementById('userAvatar');
  const logoutButton = document.getElementById('logoutButton');

  if (username) username.textContent = 'Not logged in';
  if (role) role.textContent = '';
  if (avatar) avatar.textContent = 'U';
  if (logoutButton) logoutButton.hidden = true;

  title.textContent = 'Login';
  subtitle.textContent = 'Sign in to FreshMart Management System';

  content.innerHTML = `
    <div class="panel" style="max-width:450px;margin:50px auto;padding:30px;">
      <div class="panel-heading">
        <div>
          <h2>Welcome to FreshMart</h2>
          <p>Enter your account details to continue.</p>
        </div>
      </div>

      ${errorMessage ? `<div class="alert">${escapeHTML(errorMessage)}</div>` : ''}

      <form id="loginForm">
        <div class="field">
          <label for="loginUsername">Username</label>
          <input id="loginUsername" name="username"
            autocomplete="username" required autofocus>
        </div>

        <div class="field">
          <label for="loginPassword">Password</label>
          <input id="loginPassword" name="password" type="password"
            autocomplete="current-password" required>
        </div>

        <div class="form-actions">
          <button class="primary-btn" id="loginButton" type="submit">Sign In</button>
        </div>
      </form>
    </div>
  `;
}

async function login(username, password) {
  const result = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password })
  });

  currentUser = result.user;

  if (!currentUser) {
    throw new Error('Login response did not contain a user account.');
  }

  applyRolePermissions();
  toast(`Welcome, ${currentUser.username}.`);
  setPage('dashboard');
}

async function logout() {
  try {
    await api('/api/auth/logout', {
      method: 'POST',
      body: JSON.stringify({})
    });

    currentUser = null;
    cart = [];
    lastReceipt = null;

    renderLogin();
    toast('You have been logged out.');
  } catch (error) {
    toast(error.message);
  }
}

async function initializeApp() {
  try {
    const result = await api('/api/auth/me');
    currentUser = result.user;

    if (!currentUser) {
      renderLogin();
      return;
    }

    applyRolePermissions();
    setPage('dashboard');
  } catch (error) {
    if (error.status === 401) {
      renderLogin();
      return;
    }

    renderLogin('Unable to connect to FreshMart. Please try again.');
  }
}

document.getElementById('logoutButton')?.addEventListener('click', logout);

// NAVIGATION

function setPage(page) {
  if (!pageInfo[page]) return;
  if (!currentUser) return;

  const cashierPages = ['dashboard', 'pos', 'customers'];

  if (currentUser.role === 'cashier' && !cashierPages.includes(page)) {
    toast('You do not have permission to access this page.');
    return;
  }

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
    if (error.status === 401) {
      renderLogin('Your session has expired. Please sign in again.');
      return;
    }

    showError(error);
  }
}

// DASHBOARD

async function renderDashboard() {
  const data = await api('/api/dashboard');
  const recent = data.recentSales || data.recent_sales || [];

  const lowStock = currentUser?.role === 'admin'
    ? await api('/api/inventory/low-stock')
    : [];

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
          <div>
            <h2>Recent Transactions</h2>
            <p>Latest supermarket sales</p>
          </div>

          ${currentUser?.role === 'admin'
            ? '<button class="secondary-btn" data-action="go-reports">View reports</button>'
            : ''}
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
          <div>
            <h2>Low Stock Products</h2>
            <p>Stock level needs attention</p>
          </div>
        </div>

        ${table(
          ['Product', 'Stock'],
          lowStock.map(p => `<tr>
            <td>${escapeHTML(p.name)}</td>
            <td><span class="status pending">${escapeHTML(p.stock)}</span></td>
          </tr>`).join('')
        )}

        ${currentUser?.role === 'admin'
          ? '<button class="secondary-btn" data-action="go-inventory">Manage inventory</button>'
          : ''}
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
        <div>
          <h2>Sales Report Filters</h2>
          <p>Filter sales by date and supermarket branch</p>
        </div>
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

          <p>
            Branch: ${escapeHTML(filters.branch || 'All branches')} |
            Period: ${escapeHTML(filters.from || 'Beginning')} to ${escapeHTML(filters.to || 'Today')}
          </p>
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
          <div>
            <h2>Product Catalogue</h2>
            <p>Select products to add to the cart</p>
          </div>
        </div>

        <div class="toolbar">
          <input id="posSearch" placeholder="Search products...">
        </div>

        <div id="productGrid" class="product-grid"></div>
      </section>

      <section class="panel">
        <div class="panel-heading">
          <div>
            <h2>Current Sale</h2>
            <p>Review items before checkout</p>
          </div>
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

        <div class="cart-total">
          <span>Total</span>
          <span id="cartTotal">${money(0)}</span>
        </div>

        <button class="primary-btn" style="width:100%" data-action="checkout">
          Complete Sale
        </button>

        <button class="secondary-btn" style="width:100%;margin-top:8px" data-action="clear-cart">
          Clear Cart
        </button>

        <button class="secondary-btn" style="width:100%;margin-top:8px" data-action="reprint-receipt">
          Reprint Receipt
        </button>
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
          ${Number(p.stock) <= 0 ? 'disabled' : ''}>
          Add to cart
        </button>
      </div>
    `).join('') || '<p class="empty">No products found.</p>';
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
    </div>
  `).join('') || '<div class="empty">Your cart is empty.</div>';

  const total = cart.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );

  document.getElementById('cartTotal').textContent = money(total);
}

function renderReceipt(receiptData) {
  lastReceipt = receiptData;

  const receipt = receiptData.receipt || receiptData;
  const items = receipt.items || [];

  content.innerHTML = `
    <div class="receipt-container">
      <div class="receipt" id="receipt">
        <h2>FRESHMART</h2>
        <p class="receipt-center">Supermarket Management System</p>
        <hr>
        <p>Receipt No: ${escapeHTML(receipt.receipt_number || receipt.id || '')}</p>
        <p>Date: ${escapeHTML(receipt.created_at || new Date().toLocaleString())}</p>
        <p>Cashier: ${escapeHTML(receipt.cashier || currentUser?.username || '')}</p>
        <p>Branch: ${escapeHTML(receipt.branch || '')}</p>
        <hr>
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th>Qty</th>
              <th>Price</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            ${items.map(item => `
              <tr>
                <td>${escapeHTML(item.product_name || item.name || '')}</td>
                <td>${Number(item.quantity || 0)}</td>
                <td>${money(item.unit_price || item.price || 0)}</td>
                <td>${money(item.subtotal || (Number(item.quantity || 0) * Number(item.unit_price || item.price || 0)))}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        <hr>
        <h3>Total: ${money(receipt.total_amount || receipt.total || 0)}</h3>
        <p>Payment: ${escapeHTML(receipt.payment_method || 'Cash')}</p>
        <p>Thank you for shopping with us!</p>
      </div>
      <div class="receipt-actions">
        <button class="btn btn-primary" data-action="print-receipt">Print Receipt</button>
        <button class="btn btn-secondary" data-action="new-sale">New Sale</button>
      </div>
    </div>
  `;
}

async function checkout() {
  if (!cart.length) {
    toast('Your cart is empty.', 'error');
    return;
  }

  const branch = document.getElementById('branch')?.value || '';
  const customerId = document.getElementById('posCustomer')?.value || null;

  const saleData = {
    branch,
    customer_id: customerId || null,
    items: cart.map(item => ({
      product_id: item.product_id || item.id,
      quantity: Number(item.quantity)
    }))
  };

  try {
    const result = await api('/api/sales', {
      method: 'POST',
      body: JSON.stringify(saleData)
    });

    cart = [];
    toast('Sale completed successfully.', 'success');
    renderReceipt(result);
  } catch (error) {
    showError(error);
  }
}

async function reprintReceipt() {
  const receiptNumber = document.getElementById('receiptNumber')?.value?.trim();

  if (!receiptNumber) {
    toast('Enter a receipt number.', 'error');
    return;
  }

  try {
    const result = await api(`/api/sales/${encodeURIComponent(receiptNumber)}`);
    renderReceipt(result);
  } catch (error) {
    showError(error);
  }
}

function printArea(elementId = 'receipt') {
  const area = document.getElementById(elementId);

  if (!area) {
    toast('Nothing to print.', 'error');
    return;
  }

  const printWindow = window.open('', '_blank', 'width=800,height=700');

  if (!printWindow) {
    toast('Please allow pop-ups to print.', 'error');
    return;
  }

  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>FreshMart Print</title>
      <style>
        body { font-family: Arial, sans-serif; padding: 20px; color: #000; }
        .receipt { max-width: 420px; margin: auto; }
        .receipt-center { text-align: center; }
        table { width: 100%; border-collapse: collapse; margin-top: 15px; }
        th, td { padding: 7px 4px; border-bottom: 1px solid #ddd; text-align: left; }
        h2, h3 { text-align: center; }
        @media print { body { padding: 0; } }
      </style>
    </head>
    <body>${area.innerHTML}</body>
    </html>
  `);

  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
}

async function renderInventory() {
  try {
    const [productsResult, archivedResult] = await Promise.all([
      api('/api/products'),
      api('/api/products/archived')
    ]);

    const productsList = productsResult.products || productsResult;
    const archivedList = archivedResult.products || archivedResult;

    content.innerHTML = `
      <div class="page-section">
        <div class="section-header">
          <h2>Inventory Management</h2>
          <button class="btn btn-primary" data-action="reset-product-form">Add Product</button>
        </div>

        <div class="form-card" id="productFormCard">
          <h3 id="productFormTitle">Add Product</h3>
          <form id="productForm">
            <input type="hidden" name="id" id="productId">
            <div class="form-grid">
              <label>Product Name
                <input name="name" id="productName" required>
              </label>
              <label>Category
                <input name="category" id="productCategory">
              </label>
              <label>Barcode
                <input name="barcode" id="productBarcode">
              </label>
              <label>Cost Price
                <input type="number" name="cost_price" id="productCost" min="0" step="0.01" required>
              </label>
              <label>Selling Price
                <input type="number" name="selling_price" id="productPrice" min="0" step="0.01" required>
              </label>
              <label>Quantity
                <input type="number" name="quantity" id="productQuantity" min="0" step="1" required>
              </label>
              <label>Minimum Stock
                <input type="number" name="min_stock" id="productMinStock" min="0" step="1" value="5">
              </label>
            </div>
            <div class="form-actions">
              <button type="submit" class="btn btn-primary">Save Product</button>
              <button type="button" class="btn btn-secondary" data-action="reset-product-form">Cancel</button>
            </div>
          </form>
        </div>

        <h3>Active Products</h3>
        <div class="table-responsive">
          ${table(
            ['ID', 'Product', 'Category', 'Barcode', 'Cost Price', 'Selling Price', 'Quantity', 'Actions'],
            productsList.map(product => [
              product.id,
              escapeHTML(product.name),
              escapeHTML(product.category || ''),
              escapeHTML(product.barcode || ''),
              money(product.cost_price),
              money(product.selling_price),
              product.quantity,
              `<button class="btn btn-sm btn-secondary" data-action="edit-product" data-id="${product.id}">Edit</button>
               <button class="btn btn-sm btn-danger" data-action="archive-product" data-id="${product.id}">Archive</button>
               <button class="btn btn-sm btn-secondary" data-action="adjust-stock" data-id="${product.id}">Adjust Stock</button>`
            ])
          )}
        </div>

        <h3>Archived Products</h3>
        <div class="table-responsive">
          ${table(
            ['ID', 'Product', 'Category', 'Quantity', 'Actions'],
            archivedList.map(product => [
              product.id,
              escapeHTML(product.name),
              escapeHTML(product.category || ''),
              product.quantity,
              `<button class="btn btn-sm btn-primary" data-action="restore-product" data-id="${product.id}">Restore</button>`
            ])
          )}
        </div>
      </div>
    `;
  } catch (error) {
    showError(error);
  }
}

function resetProductForm() {
  const form = document.getElementById('productForm');
  if (form) form.reset();

  const idField = document.getElementById('productId');
  if (idField) idField.value = '';

  const title = document.getElementById('productFormTitle');
  if (title) title.textContent = 'Add Product';
}

async function renderOrders() {
  try {
    const [ordersResult, suppliersResult] = await Promise.all([
      api('/api/supplier-orders'),
      api('/api/suppliers')
    ]);

    const orders = ordersResult.orders || ordersResult;
    const suppliers = suppliersResult.suppliers || suppliersResult;

    content.innerHTML = `
      <div class="page-section">
        <h2>Supplier Orders</h2>

        <div class="form-card">
          <h3>Create Supplier Order</h3>
          <form id="orderForm">
            <div class="form-grid">
              <label>Supplier
                <select name="supplier_id" required>
                  <option value="">Select Supplier</option>
                  ${suppliers.map(supplier => `
                    <option value="${supplier.id}">${escapeHTML(supplier.name)}</option>
                  `).join('')}
                </select>
              </label>
              <label>Product
                <select name="product_id" required>
                  <option value="">Select Product</option>
                  ${(products || []).map(product => `
                    <option value="${product.id}">${escapeHTML(product.name)}</option>
                  `).join('')}
                </select>
              </label>
              <label>Quantity
                <input type="number" name="quantity" min="1" required>
              </label>
              <label>Unit Cost
                <input type="number" name="unit_cost" min="0" step="0.01" required>
              </label>
            </div>
            <button class="btn btn-primary" type="submit">Create Order</button>
          </form>
        </div>

        <h3>Order History</h3>
        ${table(
          ['Order ID', 'Supplier', 'Product', 'Quantity', 'Unit Cost', 'Status', 'Date', 'Actions'],
          orders.map(order => [
            order.id,
            escapeHTML(order.supplier_name || ''),
            escapeHTML(order.product_name || ''),
            order.quantity,
            money(order.unit_cost),
            escapeHTML(order.status || ''),
            escapeHTML(order.created_at || ''),
            order.status !== 'received'
              ? `<button class="btn btn-sm btn-primary" data-action="receive-order" data-id="${order.id}">Receive</button>`
              : 'Received'
          ])
        )}
      </div>
    `;
  } catch (error) {
    showError(error);
  }
}

async function renderCustomers() {
  try {
    const result = await api('/api/customers');
    const customersList = result.customers || result;

    content.innerHTML = `
      <div class="page-section">
        <div class="section-header">
          <h2>Customers & Loyalty</h2>
        </div>

        <div class="form-card">
          <h3>Register Customer</h3>
          <form id="customerForm">
            <div class="form-grid">
              <label>Full Name
                <input name="name" required>
              </label>
              <label>Phone Number
                <input name="phone" required>
              </label>
              <label>Email
                <input name="email" type="email">
              </label>
            </div>
            <button class="btn btn-primary" type="submit">Register Customer</button>
          </form>
        </div>

        <h3>Customer List</h3>
        ${table(
          ['ID', 'Name', 'Phone', 'Email', 'Loyalty Points', 'Actions'],
          customersList.map(customer => [
            customer.id,
            escapeHTML(customer.name),
            escapeHTML(customer.phone || ''),
            escapeHTML(customer.email || ''),
            customer.points || 0,
            `<button class="btn btn-sm btn-secondary" data-action="update-points" data-id="${customer.id}">Update Points</button>`
          ])
        )}
      </div>
    `;
  } catch (error) {
    showError(error);
  }
}

// NAVIGATION
document.querySelectorAll('.nav-item').forEach(button => {
  button.addEventListener('click', () => {
    setPage(button.dataset.page);
  });
});

// BUTTON ACTIONS
content.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;

  const action = button.dataset.action;
  const id = button.dataset.id;

  try {
    switch (action) {
      case 'go-reports':
        setPage('reports');
        break;

      case 'go-inventory':
        setPage('inventory');
        break;

      case 'add-cart': {
        const product = products.find(item => String(item.id) === String(id));
        if (product) addToCart(product);
        break;
      }

      case 'increase-cart':
        updateCartQuantity(id, 1);
        break;

      case 'decrease-cart':
        updateCartQuantity(id, -1);
        break;

      case 'clear-cart':
        cart = [];
        renderCart();
        break;

      case 'checkout':
        button.disabled = true;
        button.textContent = 'Processing...';
        await checkout();
        break;

      case 'print-receipt':
        printArea('receipt');
        break;

      case 'reprint-receipt':
        await reprintReceipt();
        break;

      case 'new-sale':
        cart = [];
        setPage('pos');
        break;

      case 'print-report':
        printArea('pageContent');
        break;

      case 'reset-reports':
        setPage('reports');
        break;

      case 'edit-product': {
        const result = await api(`/api/products/${id}`);
        const product = result.product || result;

        setPage('inventory');

        setTimeout(() => {
          document.getElementById('productId').value = product.id;
          document.getElementById('productName').value = product.name || '';
          document.getElementById('productCategory').value = product.category || '';
          document.getElementById('productBarcode').value = product.barcode || '';
          document.getElementById('productCost').value = product.cost_price || 0;
          document.getElementById('productPrice').value = product.selling_price || 0;
          document.getElementById('productQuantity').value = product.quantity || 0;
          document.getElementById('productMinStock').value = product.min_stock || 5;

          const title = document.getElementById('productFormTitle');
          if (title) title.textContent = 'Edit Product';
        }, 300);
        break;
      }

      case 'archive-product':
        if (confirm('Are you sure you want to archive this product?')) {
          await api(`/api/products/${id}/archive`, { method: 'PATCH' });
          toast('Product archived successfully.', 'success');
          await renderInventory();
        }
        break;

      case 'restore-product':
        if (confirm('Restore this product?')) {
          await api(`/api/products/${id}/restore`, { method: 'PATCH' });
          toast('Product restored successfully.', 'success');
          await renderInventory();
        }
        break;

      case 'adjust-stock': {
        const quantity = prompt('Enter the new stock quantity:');
        if (quantity === null) break;

        const newQuantity = Number(quantity);
        if (!Number.isInteger(newQuantity) || newQuantity < 0) {
          toast('Enter a valid non-negative whole number.', 'error');
          break;
        }

        await api(`/api/products/${id}/stock`, {
          method: 'PATCH',
          body: JSON.stringify({ quantity: newQuantity })
        });

        toast('Stock updated successfully.', 'success');
        await renderInventory();
        break;
      }

      case 'receive-order':
        if (confirm('Mark this supplier order as received?')) {
          await api(`/api/supplier-orders/${id}/receive`, {
            method: 'PATCH'
          });
          toast('Order marked as received.', 'success');
          await renderOrders();
        }
        break;

      case 'update-points': {
        const points = prompt('Enter the number of loyalty points to add:');
        if (points === null) break;

        const amount = Number(points);
        if (!Number.isInteger(amount) || amount < 0) {
          toast('Enter a valid non-negative whole number.', 'error');
          break;
        }

        await api(`/api/customers/${id}/points`, {
          method: 'PATCH',
          body: JSON.stringify({ points: amount })
        });

        toast('Customer points updated.', 'success');
        await renderCustomers();
        break;
      }

      case 'reset-product-form':
        resetProductForm();
        break;

      default:
        console.warn('Unknown action:', action);
    }
  } catch (error) {
    showError(error);
  } finally {
    if (action === 'checkout') {
      button.disabled = false;
      button.textContent = 'Checkout';
    }
  }
});

// FORM SUBMISSIONS
content.addEventListener('submit', async event => {
  const form = event.target.closest('form');
  if (!form) return;

  event.preventDefault();

  const formData = new FormData(form);
  const values = Object.fromEntries(formData.entries());

  try {
    // LOGIN
    if (form.id === 'loginForm') {
      const submitButton = form.querySelector('button[type="submit"]');
      if (submitButton) {
        submitButton.disabled = true;
        submitButton.textContent = 'Signing in...';
      }

      try {
        await login(values.username.trim(), values.password);
      } catch (error) {
        const errorBox = document.getElementById('loginError');
        if (errorBox) {
          errorBox.textContent = error.message || 'Login failed.';
          errorBox.hidden = false;
        } else {
          showError(error);
        }

        if (submitButton) {
          submitButton.disabled = false;
          submitButton.textContent = 'Sign In';
        }
      }
      return;
    }

    // REPORT FILTER
    if (form.id === 'reportsFilter') {
      const params = new URLSearchParams();

      if (values.start_date) params.set('start_date', values.start_date);
      if (values.end_date) params.set('end_date', values.end_date);

      const result = await api(`/api/reports?${params.toString()}`);
      renderReports(result);
      return;
    }

    // PRODUCT FORM
    if (form.id === 'productForm') {
      const productId = values.id;
      delete values.id;

      const payload = {
        ...values,
        cost_price: Number(values.cost_price),
        selling_price: Number(values.selling_price),
        quantity: Number(values.quantity),
        min_stock: Number(values.min_stock || 0)
      };

      if (productId) {
        await api(`/api/products/${productId}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
        toast('Product updated successfully.', 'success');
      } else {
        await api('/api/products', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        toast('Product added successfully.', 'success');
      }

      await renderInventory();
      return;
    }

    // SUPPLIER FORM
    if (form.id === 'supplierForm') {
      await api('/api/suppliers', {
        method: 'POST',
        body: JSON.stringify(values)
      });

      toast('Supplier added successfully.', 'success');
      await renderSuppliers();
      return;
    }

    // SUPPLIER ORDER FORM
    if (form.id === 'orderForm') {
      const payload = {
        supplier_id: Number(values.supplier_id),
        product_id: Number(values.product_id),
        quantity: Number(values.quantity),
        unit_cost: Number(values.unit_cost)
      };

      await api('/api/supplier-orders', {
        method: 'POST',
        body: JSON.stringify(payload)
      });

      toast('Supplier order created.', 'success');
      await renderOrders();
      return;
    }

    // CUSTOMER FORM
    if (form.id === 'customerForm') {
      await api('/api/customers', {
        method: 'POST',
        body: JSON.stringify(values)
      });

      toast('Customer registered successfully.', 'success');
      await renderCustomers();
      return;
    }
  } catch (error) {
    showError(error);
  }
});

// START APPLICATION
initializeApp();
