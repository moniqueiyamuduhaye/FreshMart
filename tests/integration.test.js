const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const { createApp } = require('../src/app');

process.env.SESSION_SECRET =
  'freshmart-integration-test-secret-2026-not-production';

const TEST_PASSWORD = 'TestAdminPassword123!';
const PASSWORD_HASH = bcrypt.hashSync(TEST_PASSWORD, 4);

function mockPool() {
  return {
    async query(sql, values = []) {
      if (sql.includes('SELECT 1')) {
        return { rows: [{ '?column?': 1 }] };
      }

      if (sql.includes('FROM users')) {
        const username = values[0];

        if (username === 'testadmin') {
          return {
            rows: [{
              id: 1,
              username: 'testadmin',
              password_hash: PASSWORD_HASH,
              role: 'admin',
              is_active: true
            }]
          };
        }

        if (username === 'testcashier') {
          return {
            rows: [{
              id: 2,
              username: 'testcashier',
              password_hash: PASSWORD_HASH,
              role: 'cashier',
              is_active: true
            }]
          };
        }

        return { rows: [] };
      }

      if (sql.includes('FROM products')) {
        return {
          rows: [{
            id: 1,
            sku: 'FM-MILK-01',
            name: 'Fresh Milk',
            category: 'Dairy',
            price: 850,
            stock: 80
          }]
        };
      }

      if (sql.includes('FROM sales')) {
        return {
          rows: [{
            revenue: 4250,
            transactions: 5,
            average_basket: 850
          }]
        };
      }

      return { rows: [] };
    }
  };
}

function createTestApp() {
  return createApp(mockPool(), {
    sessionStore: new session.MemoryStore()
  });
}

async function login(agent, username) {
  const response = await agent
    .post('/api/auth/login')
    .send({
      username,
      password: TEST_PASSWORD
    });

  assert.equal(response.status, 200, 'Login should succeed');
  return response;
}

test('GET /api/health returns healthy status', async () => {
  const app = createTestApp();

  const response = await request(app).get('/api/health');

  assert.equal(response.status, 200);
  assert.equal(response.body.status, 'ok');
});

test('GET /api/products rejects unauthenticated requests', async () => {
  const app = createTestApp();

  const response = await request(app).get('/api/products');

  assert.equal(response.status, 401);
});

test('GET /api/products returns the catalog after admin login', async () => {
  const app = createTestApp();
  const agent = request.agent(app);

  await login(agent, 'testadmin');

  const response = await agent.get('/api/products');

  assert.equal(response.status, 200);
  assert.equal(response.body[0].name, 'Fresh Milk');
});

test('GET /api/reports/daily returns report totals for admin', async () => {
  const app = createTestApp();
  const agent = request.agent(app);

  await login(agent, 'testadmin');

  const response = await agent.get(
    '/api/reports/daily?branch=Remera'
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.transactions, 5);
  assert.equal(response.body.revenue, 4250);
});

test('Cashier cannot access administrator reports', async () => {
  const app = createTestApp();
  const agent = request.agent(app);

  await login(agent, 'testcashier');

  const response = await agent.get('/api/reports/daily');

  assert.equal(response.status, 403);
});
