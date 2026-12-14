const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
const { createApp } = require('./app');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || 'freshmart',
  user: process.env.DB_USER || 'freshmart',
  password: process.env.DB_PASSWORD || 'freshmart',
});

async function initializeDatabase() {
  const schema = fs.readFileSync(path.join(__dirname, '..', 'database', 'schema.sql'), 'utf8');
  await pool.query(schema);
}

async function start() {
  await initializeDatabase();
  const app = createApp(pool);
  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => console.log(`FreshMart API listening on port ${port}`));
}

start().catch((error) => {
  console.error('Failed to start FreshMart:', error);
  process.exit(1);
});
