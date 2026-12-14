const express = require('express');
const path = require('path');

function createApp(pool) {
  const app = express();
  app.use(express.json());
  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.get('/api/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok', service: 'FreshMart API' });
    } catch (_error) {
      res.status(503).json({ status: 'degraded', service: 'FreshMart API' });
    }
  });

  app.get('/api/products', async (_req, res, next) => {
    try {
      const result = await pool.query('SELECT id, sku, name, category, price, stock FROM products ORDER BY name');
      res.json(result.rows);
    } catch (error) { next(error); }
  });

  app.post('/api/sales', async (req, res, next) => {
    const client = await pool.connect();
    try {
      const { branch, cashier, items } = req.body;
      if (!branch || !cashier || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'branch, cashier and items are required' });
      }

      await client.query('BEGIN');
      let total = 0;
      const saleItems = [];
      for (const item of items) {
        const productResult = await client.query('SELECT id, name, price, stock FROM products WHERE id = $1 FOR UPDATE', [item.productId]);
        if (productResult.rows.length === 0) throw Object.assign(new Error('Product not found'), { status: 404 });
        const product = productResult.rows[0];
        const quantity = Number(item.quantity);
        if (!Number.isInteger(quantity) || quantity < 1) throw Object.assign(new Error('Quantity must be a positive integer'), { status: 400 });
        if (product.stock < quantity) throw Object.assign(new Error(`Insufficient stock for ${product.name}`), { status: 409 });

        const lineTotal = Number(product.price) * quantity;
        total += lineTotal;
        saleItems.push({ productId: product.id, quantity, unitPrice: Number(product.price), lineTotal });
        await client.query('UPDATE products SET stock = stock - $1 WHERE id = $2', [quantity, product.id]);
      }

      const saleResult = await client.query(
        'INSERT INTO sales (branch, cashier, total) VALUES ($1, $2, $3) RETURNING id, branch, cashier, total, created_at',
        [branch, cashier, total]
      );
      const sale = saleResult.rows[0];
      for (const item of saleItems) {
        await client.query(
          'INSERT INTO sale_items (sale_id, product_id, quantity, unit_price, line_total) VALUES ($1, $2, $3, $4, $5)',
          [sale.id, item.productId, item.quantity, item.unitPrice, item.lineTotal]
        );
      }
      await client.query('COMMIT');
      res.status(201).json({ ...sale, items: saleItems });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      if (error.status) return res.status(error.status).json({ error: error.message });
      next(error);
    } finally {
      client.release();
    }
  });

  app.get('/api/reports/daily', async (req, res, next) => {
    try {
      const branch = req.query.branch;
      const params = branch ? [branch] : [];
      const result = await pool.query(
        `SELECT COALESCE(SUM(total), 0)::float AS revenue,
                COUNT(*)::int AS transactions
         FROM sales
         WHERE created_at >= CURRENT_DATE
         ${branch ? 'AND branch = $1' : ''}`,
        params
      );
      res.json({ date: new Date().toISOString().slice(0, 10), ...result.rows[0] });
    } catch (error) { next(error); }
  });

  app.use((error, _req, res, _next) => {
    console.error(error);
    res.status(500).json({ error: 'Internal server error' });
  });
  return app;
}

module.exports = { createApp };
