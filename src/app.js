const express = require('express');
const path = require('path');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const rateLimit = require('express-rate-limit');
const { authenticateUser, requireAuth } = require('./auth');

function httpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function createApp(pool, options = {}) {
  const app = express();
  const sessionSecret = process.env.SESSION_SECRET;

  if (!sessionSecret || sessionSecret.length < 32) {
    throw new Error('SESSION_SECRET must be configured with at least 32 characters');
  }

  app.use(express.json({ limit: '1mb' }));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  // Reject cross-origin state-changing browser requests.
  app.use((req, res, next) => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
    const origin = req.get('origin');
    if (!origin) return next();
    try {
      const originUrl = new URL(origin);
      const forwardedProto = req.get('x-forwarded-proto');
      const requestProto = forwardedProto ? forwardedProto.split(',')[0].trim() : req.protocol;
      if (originUrl.host !== req.get('host') || originUrl.protocol !== `${requestProto}:`) {
        return res.status(403).json({ error: 'Invalid request origin' });
      }
      next();
    } catch (_error) {
      return res.status(403).json({ error: 'Invalid request origin' });
    }
  });

  app.use(session({
    name: 'freshmart.sid',
    store: options.sessionStore || new PgSession({ pool, tableName: 'user_sessions', createTableIfMissing: true }),
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      secure: process.env.COOKIE_SECURE === 'true',
      sameSite: 'strict',
      maxAge: 8 * 60 * 60 * 1000
    }
  }));

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many login attempts. Please try again later.' }
  });

  app.post('/api/auth/login', loginLimiter, async (req, res, next) => {
    try {
      const { username, password } = req.body || {};
      if (typeof username !== 'string' || typeof password !== 'string' ||
          !username.trim() || !password || password.length > 200) {
        return res.status(400).json({ error: 'Username and password are required' });
      }
      const user = await authenticateUser(pool, username.trim(), password);
      if (!user) return res.status(401).json({ error: 'Invalid username or password' });

      req.session.regenerate(error => {
        if (error) return next(error);
        req.session.user = user;
        req.session.save(saveError => {
          if (saveError) return next(saveError);
          res.json({ user });
        });
      });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/auth/me', (req, res) => {
    if (!req.session || !req.session.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    res.json({ user: req.session.user });
  });

  app.post('/api/auth/logout', (req, res, next) => {
    if (!req.session) return res.json({ message: 'Logged out' });
    req.session.destroy(error => {
      if (error) return next(error);
      res.clearCookie('freshmart.sid', {
        httpOnly: true,
        secure: process.env.COOKIE_SECURE === 'true',
        sameSite: 'strict'
      });
      res.json({ message: 'Logged out successfully' });
    });
  });

  // Protect every API route except health and authentication.
  app.use('/api', (req, res, next) => {
    if (req.path === '/health' || req.path.startsWith('/auth/')) return next();
    requireAuth(req, res, next);
  });

  // Enforce role permissions centrally.
  app.use('/api', (req, res, next) => {
    if (req.path === '/health' || req.path.startsWith('/auth/')) return next();
    const role = req.session.user.role;
    const method = req.method;
    const route = req.path;

    const adminOnly =
      route.startsWith('/reports') ||
      route.startsWith('/inventory') ||
      route.startsWith('/suppliers') ||
      route.startsWith('/supplier-orders') ||
      (route.startsWith('/products') && method !== 'GET') ||
      (route === '/products' && req.query.includeArchived === 'true') ||
      (/^\/customers\/\d+\/points$/.test(route));

    if (adminOnly && role !== 'admin') {
      return res.status(403).json({ error: 'You do not have permission to perform this action' });
    }
    next();
  });

  // Health check
  app.get('/api/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok', service: 'FreshMart API' });
    } catch (_error) {
      res.status(503).json({ status: 'degraded', service: 'FreshMart API' });
    }
  });

  // Dashboard statistics
  app.get('/api/dashboard', async (_req, res, next) => {
    try {
      const [sales, stock, recent] = await Promise.all([
        pool.query(`
          SELECT
            COALESCE(SUM(total), 0)::float AS revenue,
            COUNT(*)::int AS transactions,
            COALESCE(AVG(total), 0)::float AS average_basket
          FROM sales
          WHERE created_at >= CURRENT_DATE
        `),
        pool.query(`
          SELECT COUNT(*)::int AS low_stock
          FROM products
          WHERE stock <= 10
        `),
        pool.query(`
          SELECT id, branch, cashier, total, created_at
          FROM sales
          ORDER BY created_at DESC
          LIMIT 8
        `)
      ]);

      res.json({
        ...sales.rows[0],
        low_stock: stock.rows[0].low_stock,
        recent_sales: recent.rows
      });
    } catch (error) {
      next(error);
    }
  });

  // Products - full CRUD with safe archiving
  app.get('/api/products', async (req, res, next) => {
    try {
      const includeArchived = req.query.includeArchived === 'true';

      const result = await pool.query(
        `SELECT id, sku, name, category, price, stock, is_active
         FROM products
         WHERE ($1::boolean = TRUE OR is_active = TRUE)
         ORDER BY name`,
        [includeArchived]
      );

      res.json(result.rows);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/products', async (req, res, next) => {
    try {
      const { sku, name, category, price, stock } = req.body;

      if (
        typeof sku !== 'string' || !sku.trim() || sku.trim().length > 40 ||
        typeof name !== 'string' || !name.trim() || name.trim().length > 100 ||
        typeof category !== 'string' || !category.trim() || category.trim().length > 60 ||
        price === undefined || price === null || price === '' ||
        !Number.isFinite(Number(price)) || Number(price) < 0 ||
        stock === undefined || stock === null || stock === '' ||
        !Number.isInteger(Number(stock)) || Number(stock) < 0
      ) {
        return res.status(400).json({ error: 'Enter valid product details' });
      }

      const result = await pool.query(
        `INSERT INTO products (sku, name, category, price, stock)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, sku, name, category, price, stock, is_active`,
        [sku.trim(), name.trim(), category.trim(), Number(price), Number(stock)]
      );

      res.status(201).json(result.rows[0]);
    } catch (error) {
      if (error.code === '23505') {
        return res.status(409).json({ error: 'SKU already exists' });
      }
      next(error);
    }
  });

  app.patch('/api/products/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);

      if (!Number.isInteger(id) || id < 1) {
        return res.status(400).json({ error: 'Invalid product ID' });
      }

      const allowedFields = {
        sku: 'sku',
        name: 'name',
        category: 'category',
        price: 'price',
        stock: 'stock',
        is_active: 'is_active'
      };

      const fields = Object.keys(req.body);

      if (fields.length === 0 || fields.some(field => !allowedFields[field])) {
        return res.status(400).json({ error: 'Provide valid product fields to update' });
      }

      const updates = [];
      const values = [];

      for (const field of fields) {
        let value = req.body[field];

        if (['sku', 'name', 'category'].includes(field)) {
          const limits = { sku: 40, name: 100, category: 60 };

          if (typeof value !== 'string' || !value.trim() || value.trim().length > limits[field]) {
            return res.status(400).json({ error: `Invalid ${field}` });
          }

          value = value.trim();
        }

        if (field === 'price') {
          if (value === null || value === '' || !Number.isFinite(Number(value)) || Number(value) < 0) {
            return res.status(400).json({ error: 'Price must be a non-negative number' });
          }

          value = Number(value);
        }

        if (field === 'stock') {
          if (value === null || value === '' || !Number.isInteger(Number(value)) || Number(value) < 0) {
            return res.status(400).json({ error: 'Stock must be a non-negative integer' });
          }

          value = Number(value);
        }

        if (field === 'is_active' && typeof value !== 'boolean') {
          return res.status(400).json({ error: 'is_active must be true or false' });
        }

        values.push(value);
        updates.push(`${allowedFields[field]} = $${values.length}`);
      }

      values.push(id);

      const result = await pool.query(
        `UPDATE products
         SET ${updates.join(', ')}
         WHERE id = $${values.length}
         RETURNING id, sku, name, category, price, stock, is_active`,
        values
      );

      if (!result.rows.length) {
        return res.status(404).json({ error: 'Product not found' });
      }

      res.json(result.rows[0]);
    } catch (error) {
      if (error.code === '23505') {
        return res.status(409).json({ error: 'SKU already exists' });
      }
      next(error);
    }
  });

  // Archive instead of permanently deleting historical products
  app.delete('/api/products/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);

      if (!Number.isInteger(id) || id < 1) {
        return res.status(400).json({ error: 'Invalid product ID' });
      }

      const result = await pool.query(
        `UPDATE products
         SET is_active = FALSE
         WHERE id = $1
         RETURNING id, sku, name, category, price, stock, is_active`,
        [id]
      );

      if (!result.rows.length) {
        return res.status(404).json({ error: 'Product not found' });
      }

      res.json({
        message: 'Product archived successfully',
        product: result.rows[0]
      });
    } catch (error) {
      next(error);
    }
  });
    // Complete a POS sale and automatically award loyalty points
  app.post('/api/sales', async (req, res, next) => {
    let client;

    try {
      const { branch, items, customerId } = req.body;
      const cashier = req.session.user.username;

      if (!branch || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({
          error: 'branch and items are required'
        });
      }

      if (customerId !== undefined && customerId !== null &&
          (!Number.isInteger(Number(customerId)) || Number(customerId) < 1)) {
        return res.status(400).json({ error: 'Invalid customer ID' });
      }

      client = await pool.connect();
      await client.query('BEGIN');

      let customer = null;

      if (customerId) {
        const customerResult = await client.query(
          `SELECT id, name, phone, points
           FROM loyalty_customers
           WHERE id = $1
           FOR UPDATE`,
          [Number(customerId)]
        );

        if (!customerResult.rows.length) {
          throw httpError('Customer not found', 404);
        }

        customer = customerResult.rows[0];
      }

      let total = 0;
      const saleItems = [];

      for (const item of items) {
        const productResult = await client.query(
          `SELECT id, sku, name, price, stock
           FROM products
           WHERE id = $1
           FOR UPDATE`,
          [item.productId]
        );

        if (!productResult.rows.length) {
          throw httpError('Product not found', 404);
        }

        const product = productResult.rows[0];
        const quantity = Number(item.quantity);

        if (!Number.isInteger(quantity) || quantity < 1) {
          throw httpError('Quantity must be a positive integer', 400);
        }

        if (Number(product.stock) < quantity) {
          throw httpError(`Insufficient stock for ${product.name}`, 409);
        }

        const unitPrice = Number(product.price);
        const lineTotal = unitPrice * quantity;

        total += lineTotal;

        saleItems.push({
          productId: product.id,
          sku: product.sku,
          name: product.name,
          quantity,
          unitPrice,
          lineTotal
        });

        await client.query(
          'UPDATE products SET stock = stock - $1 WHERE id = $2',
          [quantity, product.id]
        );
      }

      // One point for every 100 RWF spent
      const pointsEarned = customer ? Math.floor(total / 100) : 0;

      const saleResult = await client.query(
        `INSERT INTO sales (branch, cashier, total, customer_id)
         VALUES ($1, $2, $3, $4)
         RETURNING id, branch, cashier, total, created_at, customer_id`,
        [branch, cashier, total, customer ? customer.id : null]
      );

      const sale = saleResult.rows[0];

      for (const item of saleItems) {
        await client.query(
          `INSERT INTO sale_items
           (sale_id, product_id, quantity, unit_price, line_total)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            sale.id,
            item.productId,
            item.quantity,
            item.unitPrice,
            item.lineTotal
          ]
        );
      }

      let updatedCustomer = null;

      if (customer) {
        const pointsResult = await client.query(
          `UPDATE loyalty_customers
           SET points = points + $1
           WHERE id = $2
           RETURNING id, name, phone, points`,
          [pointsEarned, customer.id]
        );

        updatedCustomer = pointsResult.rows[0];
      }

      await client.query('COMMIT');

      res.status(201).json({
        ...sale,
        total: Number(sale.total),
        items: saleItems,
        customer: updatedCustomer,
        pointsEarned,
        pointsBalance: updatedCustomer
          ? updatedCustomer.points
          : 0
      });
    } catch (error) {
      if (client) {
        await client.query('ROLLBACK').catch(() => {});
      }

      if (error.status) {
        return res.status(error.status).json({
          error: error.message
        });
      }

      next(error);
    } finally {
      if (client) {
        client.release();
      }
    }
  });

  // Retrieve a saved sale receipt for reprinting
  app.get('/api/sales/:id', async (req, res, next) => {
    try {
      const saleResult = await pool.query(
        `SELECT s.id, s.branch, s.cashier, s.total, s.created_at,
                s.customer_id,
                c.name AS customer_name,
                c.phone AS customer_phone
         FROM sales s
         LEFT JOIN loyalty_customers c ON c.id = s.customer_id
         WHERE s.id = $1`,
        [req.params.id]
      );

      if (!saleResult.rows.length) {
        return res.status(404).json({ error: 'Sale not found' });
      }

      const itemsResult = await pool.query(
        `SELECT p.name, p.sku, si.quantity,
                si.unit_price, si.line_total
         FROM sale_items si
         JOIN products p ON p.id = si.product_id
         WHERE si.sale_id = $1
         ORDER BY si.id`,
        [req.params.id]
      );

      const sale = saleResult.rows[0];

      res.json({
        ...sale,
        total: Number(sale.total),
        items: itemsResult.rows.map(item => ({
          ...item,
          unit_price: Number(item.unit_price),
          line_total: Number(item.line_total)
        }))
      });
    } catch (error) {
      next(error);
    }
  });

  // Daily sales report
  app.get('/api/reports/daily', async (req, res, next) => {
    try {
      const branch = req.query.branch;
      const params = branch ? [branch] : [];

      const result = await pool.query(
        `SELECT
           COALESCE(SUM(total), 0)::float AS revenue,
           COUNT(*)::int AS transactions,
           COALESCE(AVG(total), 0)::float AS average_basket
         FROM sales
         WHERE created_at >= CURRENT_DATE
         ${branch ? 'AND branch = $1' : ''}`,
        params
      );

      res.json({
        date: new Date().toISOString().slice(0, 10),
        ...result.rows[0]
      });
    } catch (error) {
      next(error);
    }
  });

  // Filterable sales report
  app.get('/api/reports/sales', async (req, res, next) => {
    try {
      const { from, to, branch } = req.query;
      const conditions = [];
      const params = [];

      if (from) {
        params.push(from);
        conditions.push(`s.created_at >= $${params.length}::date`);
      }

      if (to) {
        params.push(to);
        conditions.push(
          `s.created_at < ($${params.length}::date + INTERVAL '1 day')`
        );
      }

      if (branch) {
        params.push(branch);
        conditions.push(`s.branch = $${params.length}`);
      }

      const whereClause = conditions.length
        ? `WHERE ${conditions.join(' AND ')}`
        : '';

      const [salesResult, summaryResult] = await Promise.all([
        pool.query(
          `SELECT s.id, s.branch, s.cashier, s.total, s.created_at,
                  c.name AS customer_name,
                  c.phone AS customer_phone
           FROM sales s
           LEFT JOIN loyalty_customers c ON c.id = s.customer_id
           ${whereClause}
           ORDER BY s.created_at DESC
           LIMIT 1000`,
          params
        ),
        pool.query(
          `SELECT
             COALESCE(SUM(s.total), 0)::float AS revenue,
             COUNT(*)::int AS transactions,
             COALESCE(AVG(s.total), 0)::float AS average_basket
           FROM sales s
           ${whereClause}`,
          params
        )
      ]);

      res.json({
        sales: salesResult.rows,
        summary: summaryResult.rows[0]
      });
    } catch (error) {
      next(error);
    }
  });

  // Inventory
  app.get('/api/inventory/low-stock', async (_req, res, next) => {
    try {
      const result = await pool.query(
        'SELECT * FROM products WHERE stock <= 10 ORDER BY stock ASC'
      );
      res.json(result.rows);
    } catch (error) {
      next(error);
    }
  });

  // Suppliers
  app.get('/api/suppliers', async (_req, res, next) => {
    try {
      const result = await pool.query(
        'SELECT * FROM suppliers ORDER BY name'
      );
      res.json(result.rows);
    } catch (error) {
      next(error);
    }
  });
    app.post('/api/suppliers', async (req, res, next) => {
    try {
      const { name, phone, email, address } = req.body;

      if (!name) {
        return res.status(400).json({
          error: 'Supplier name is required'
        });
      }

      const result = await pool.query(
        `INSERT INTO suppliers (name, phone, email, address)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [name, phone || null, email || null, address || null]
      );

      res.status(201).json(result.rows[0]);
    } catch (error) {
      next(error);
    }
  });

  // Supplier orders
  app.get('/api/supplier-orders', async (_req, res, next) => {
    try {
      const result = await pool.query(`
        SELECT o.id, o.status, o.total, o.created_at,
               s.name AS supplier_name,
               COUNT(i.id)::int AS item_count
        FROM supplier_orders o
        JOIN suppliers s ON s.id = o.supplier_id
        LEFT JOIN supplier_order_items i ON i.order_id = o.id
        GROUP BY o.id, s.name
        ORDER BY o.created_at DESC
      `);

      res.json(result.rows);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/supplier-orders', async (req, res, next) => {
    let client;

    try {
      const { supplierId, items } = req.body;

      if (!supplierId || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({
          error: 'Supplier and order items are required'
        });
      }

      client = await pool.connect();
      await client.query('BEGIN');

      let total = 0;
      const validItems = [];

      for (const item of items) {
        const quantity = Number(item.quantity);
        const unitCost = Number(item.unitCost);

        if (!Number.isInteger(quantity) || quantity < 1 ||
            !Number.isFinite(unitCost) || unitCost < 0) {
          throw httpError('Invalid order item', 400);
        }

        const product = await client.query(
          'SELECT id FROM products WHERE id = $1',
          [item.productId]
        );

        if (!product.rows.length) {
          throw httpError('Product not found', 404);
        }

        total += quantity * unitCost;

        validItems.push({
          productId: item.productId,
          quantity,
          unitCost
        });
      }

      const orderResult = await client.query(
        `INSERT INTO supplier_orders (supplier_id, total)
         VALUES ($1, $2)
         RETURNING *`,
        [supplierId, total]
      );

      const order = orderResult.rows[0];

      for (const item of validItems) {
        await client.query(
          `INSERT INTO supplier_order_items
           (order_id, product_id, quantity, unit_cost)
           VALUES ($1, $2, $3, $4)`,
          [
            order.id,
            item.productId,
            item.quantity,
            item.unitCost
          ]
        );
      }

      await client.query('COMMIT');
      res.status(201).json(order);
    } catch (error) {
      if (client) {
        await client.query('ROLLBACK').catch(() => {});
      }

      if (error.status) {
        return res.status(error.status).json({
          error: error.message
        });
      }

      next(error);
    } finally {
      if (client) {
        client.release();
      }
    }
  });

  // Receive an order and add its quantities to inventory
  app.patch('/api/supplier-orders/:id/receive', async (req, res, next) => {
    let client;

    try {
      client = await pool.connect();
      await client.query('BEGIN');

      const orderResult = await client.query(
        'SELECT * FROM supplier_orders WHERE id = $1 FOR UPDATE',
        [req.params.id]
      );

      if (!orderResult.rows.length) {
        throw httpError('Order not found', 404);
      }

      if (orderResult.rows[0].status !== 'Pending') {
        throw httpError('Only pending orders can be received', 409);
      }

      const items = await client.query(
        `SELECT product_id, quantity
         FROM supplier_order_items
         WHERE order_id = $1`,
        [req.params.id]
      );

      for (const item of items.rows) {
        await client.query(
          'UPDATE products SET stock = stock + $1 WHERE id = $2',
          [item.quantity, item.product_id]
        );
      }

      const result = await client.query(
        `UPDATE supplier_orders
         SET status = 'Received'
         WHERE id = $1
         RETURNING *`,
        [req.params.id]
      );

      await client.query('COMMIT');
      res.json(result.rows[0]);
    } catch (error) {
      if (client) {
        await client.query('ROLLBACK').catch(() => {});
      }

      if (error.status) {
        return res.status(error.status).json({
          error: error.message
        });
      }

      next(error);
    } finally {
      if (client) {
        client.release();
      }
    }
  });

  // Loyalty customers
  app.get('/api/customers', async (_req, res, next) => {
    try {
      const result = await pool.query(
        'SELECT * FROM loyalty_customers ORDER BY name'
      );
      res.json(result.rows);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/customers', async (req, res, next) => {
    try {
      const { name, phone, email } = req.body;

      if (!name || !phone) {
        return res.status(400).json({
          error: 'Customer name and phone are required'
        });
      }

      const result = await pool.query(
        `INSERT INTO loyalty_customers (name, phone, email)
         VALUES ($1, $2, $3)
         RETURNING *`,
        [name, phone, email || null]
      );

      res.status(201).json(result.rows[0]);
    } catch (error) {
      if (error.code === '23505') {
        return res.status(409).json({
          error: 'A customer with this phone number already exists'
        });
      }
      next(error);
    }
  });

  // Manually adjust loyalty points when necessary
  app.patch('/api/customers/:id/points', async (req, res, next) => {
    try {
      const points = Number(req.body.points);

      if (!Number.isInteger(points) || points < 0) {
        return res.status(400).json({
          error: 'Points must be a non-negative integer'
        });
      }

      const result = await pool.query(
        `UPDATE loyalty_customers
         SET points = $1
         WHERE id = $2
         RETURNING *`,
        [points, req.params.id]
      );

      if (!result.rows.length) {
        return res.status(404).json({
          error: 'Customer not found'
        });
      }

      res.json(result.rows[0]);
    } catch (error) {
      next(error);
    }
  });

  // Error handler
  app.use((error, _req, res, _next) => {
    console.error(error);
    res.status(error.status || 500).json({
      error: error.status ? error.message : 'Internal server error'
    });
  });

  return app;
}

module.exports = { createApp };
