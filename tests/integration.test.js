const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp } = require('../src/app');

function mockPool() {
  return {
    async query(sql) {
      if (sql.includes('SELECT 1')) return { rows: [{ '?column?': 1 }] };
      if (sql.includes('FROM products')) return { rows: [{ id: 1, sku: 'FM-MILK-01', name: 'Fresh Milk', category: 'Dairy', price: 850, stock: 80 }] };
      if (sql.includes('FROM sales')) return { rows: [{ revenue: 4250, transactions: 5 }] };
      return { rows: [] };
    }
  };
}

test('GET /api/health returns healthy status', async () => {
  const app = createApp(mockPool());
  const response = await request(app).get('/api/health');
  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'ok');
});

test('GET /api/products returns the catalog', async () => {
  const app = createApp(mockPool());
  const response = await request(app).get('/api/products');
  assert.equal(response.status, 200);
  assert.equal(response.body[0].name, 'Fresh Milk');
});

test('GET /api/reports/daily returns report totals', async () => {
  const app = createApp(mockPool());
  const response = await request(app).get('/api/reports/daily?branch=Remera');
  assert.equal(response.status, 200);
  assert.equal(response.body.transactions, 5);
});
