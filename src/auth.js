
const bcrypt = require('bcryptjs');

// Create initial administrator and cashier accounts.
// Existing accounts are not overwritten on application restart.
async function initializeUsers(pool) {
  const accounts = [
    {
      username: process.env.ADMIN_USERNAME,
      password: process.env.ADMIN_PASSWORD,
      role: 'admin'
    },
    {
      username: process.env.CASHIER_USERNAME,
      password: process.env.CASHIER_PASSWORD,
      role: 'cashier'
    }
  ];

  for (const account of accounts) {
    if (
      !account.username ||
      !account.password ||
      account.password.length < 12
    ) {
      throw new Error(
        `Invalid credentials configuration for ${account.role}`
      );
    }

    const passwordHash = await bcrypt.hash(account.password, 12);

    await pool.query(
      `INSERT INTO users (username, password_hash, role)
       VALUES ($1, $2, $3)
       ON CONFLICT (username) DO NOTHING`,
      [account.username, passwordHash, account.role]
    );
  }
}

// Verify username and password.
async function authenticateUser(pool, username, password) {
  const result = await pool.query(
    `SELECT id, username, password_hash, role, is_active
     FROM users
     WHERE username = $1`,
    [username]
  );

  if (!result.rows.length) {
    return null;
  }

  const user = result.rows[0];

  if (!user.is_active) {
    return null;
  }

  const validPassword = await bcrypt.compare(
    password,
    user.password_hash
  );

  if (!validPassword) {
    return null;
  }

  return {
    id: user.id,
    username: user.username,
    role: user.role
  };
}

// Require an authenticated session.
function requireAuth(req, res, next) {
  if (!req.session || !req.session.user) {
    return res.status(401).json({
      error: 'Authentication required'
    });
  }

  next();
}

// Restrict access to specific roles.
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session || !req.session.user) {
      return res.status(401).json({
        error: 'Authentication required'
      });
    }

    if (!roles.includes(req.session.user.role)) {
      return res.status(403).json({
        error: 'You do not have permission to perform this action'
      });
    }

    next();
  };
}

module.exports = {
  initializeUsers,
  authenticateUser,
  requireAuth,
  requireRole
};
