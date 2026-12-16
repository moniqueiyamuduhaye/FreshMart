
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

const { createApp } = require('./app');
const { initializeUsers } = require('./auth');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || 'freshmart',
  user: process.env.DB_USER || 'freshmart',
  password: process.env.DB_PASSWORD || 'freshmart',
});

async function initializeDatabase() {
  const schemaPath = path.join(
    __dirname,
    '..',
    'database',
    'schema.sql'
  );

  const schema = fs.readFileSync(schemaPath, 'utf8');

  await pool.query(schema);

  console.log('FreshMart database initialized.');
}

async function start() {
  await initializeDatabase();

  // Create administrator and cashier accounts if they do not exist.
  await initializeUsers(pool);

  const app = createApp(pool);
  const port = Number(process.env.PORT || 3000);

  app.listen(port, '0.0.0.0', () => {
    console.log(`FreshMart API listening on port ${port}`);
  });
}

start().catch(async (error) => {
  console.error('Failed to start FreshMart:', error);

  await pool.end().catch(() => {});

  process.exit(1);
});
