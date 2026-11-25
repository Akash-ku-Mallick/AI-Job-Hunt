/**
 * Idempotent Admin User Seeder for AI Job Hunt Agent.
 *
 * Usage:
 *   npm run seed:admin -- --email admin@example.com --password "StrongPassword!23" --name "Platform Admin"
 *   npm run seed:admin -- --promote --email existing.user@example.com
 *   npm run seed:admin -- --reset-password --email admin@example.com --password "NewStrongPassword!23"
 *
 * Or via environment variables (.env):
 *   ADMIN_SEED_EMAIL, ADMIN_SEED_PASSWORD, ADMIN_SEED_NAME, ADMIN_SEED_ROLE (superadmin|admin)
 */
const path = require('path');
const fs = require('fs');
const { MongoClient } = require('mongodb');
const bcrypt = require('bcryptjs');

const rootEnvPath = path.join(__dirname, '..', '..', '.env');
const dashEnvPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(rootEnvPath)) {
  require('dotenv').config({ path: rootEnvPath });
} else if (fs.existsSync(dashEnvPath)) {
  require('dotenv').config({ path: dashEnvPath });
} else {
  require('dotenv').config();
}

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (!tok.startsWith('--')) {
      out._.push(tok);
      continue;
    }
    const raw = tok.slice(2);
    const eqIdx = raw.indexOf('=');
    if (eqIdx !== -1) {
      out[raw.slice(0, eqIdx)] = raw.slice(eqIdx + 1);
      continue;
    }
    const nxt = argv[i + 1];
    if (!nxt || nxt.startsWith('--')) {
      out[raw] = true;
    } else {
      out[raw] = nxt;
      i++;
    }
  }
  return out;
}

const ALL_ADMIN_PERMISSIONS = [
  'users:read',
  'users:write',
  'behavior:read',
  'sentiment:read',
  'sentiment:refresh',
  'system:read',
  'audit:read',
];

async function seedAdmin() {
  const args = parseArgs(process.argv.slice(2));
  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB_NAME || 'job_hunt_db';

  if (!uri) {
    console.error('Error: MONGODB_URI is not configured in .env');
    process.exit(1);
  }

  const pos = args._ || [];
  const email = String(args.email || pos[0] || process.env.ADMIN_SEED_EMAIL || '').toLowerCase().trim();
  const password = String(args.password || pos[1] || process.env.ADMIN_SEED_PASSWORD || '');
  const name = String(args.name || pos[2] || process.env.ADMIN_SEED_NAME || 'Platform Admin').trim();
  const rawRole = String(args.role || pos[3] || process.env.ADMIN_SEED_ROLE || 'superadmin').toLowerCase().trim();
  const role = rawRole === 'admin' ? 'admin' : 'superadmin';
  const promote = Boolean(args.promote);
  const resetPassword = Boolean(args['reset-password']);

  if (!email || !email.includes('@')) {
    console.error('Error: Valid admin email required (--email or ADMIN_SEED_EMAIL).');
    process.exit(1);
  }

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  try {
    await client.connect();
    const db = client.db(dbName);
    const users = db.collection('users');
    const audit = db.collection('admin_audit_logs');
    const tokens = db.collection('refresh_tokens');

    const existing = await users.findOne({ email });
    const now = new Date();

    if (existing) {
      if (promote) {
        const beforeRole = existing.userType || 'user';
        await users.updateOne(
          { _id: existing._id },
          {
            $set: {
              userType: role,
              adminPermissions: ALL_ADMIN_PERMISSIONS,
              isActive: true,
              updatedAt: now,
            },
          }
        );
        await audit.insertOne({
          actorUserId: null,
          actorEmail: 'cli:seed-admin',
          action: 'ADMIN_PROMOTED',
          targetUserId: existing._id,
          details: { before: { userType: beforeRole }, after: { userType: role } },
          ipAddress: '127.0.0.1',
          userAgent: 'seed-admin.js',
          timestamp: now,
        });
        console.log(`Promoted existing user '${email}' from '${beforeRole}' to '${role}'.`);
      }

      if (resetPassword) {
        if (!password || password.length < 10) {
          console.error('Error: --reset-password requires a password of at least 10 characters.');
          process.exit(1);
        }
        const hash = await bcrypt.hash(password, 12);
        await users.updateOne(
          { _id: existing._id },
          { $set: { password: hash, updatedAt: now } }
        );
        await tokens.updateMany(
          { userId: existing._id },
          { $set: { revoked: true, sessionRevoked: true, revokedAt: now } }
        );
        await audit.insertOne({
          actorUserId: null,
          actorEmail: 'cli:seed-admin',
          action: 'ADMIN_PASSWORD_RESET',
          targetUserId: existing._id,
          details: { sessionsRevoked: true },
          ipAddress: '127.0.0.1',
          userAgent: 'seed-admin.js',
          timestamp: now,
        });
        console.log(`Password rotated and active sessions revoked for '${email}'.`);
      }

      if (!promote && !resetPassword) {
        console.log(`Admin/user '${email}' already exists (role='${existing.userType}'). Pass --promote or --reset-password to modify.`);
      }
      return;
    }

    // Creating a brand-new admin account
    if (!password || password.length < 10) {
      console.error('Error: Password must be at least 10 characters (--password or ADMIN_SEED_PASSWORD).');
      process.exit(1);
    }
    if (process.env.NODE_ENV === 'production' && password.length < 12) {
      console.error('Error: Production admin password must be at least 12 characters.');
      process.exit(1);
    }

    const hash = await bcrypt.hash(password, 12);
    const res = await users.insertOne({
      email,
      password: hash,
      userType: role,
      adminPermissions: ALL_ADMIN_PERMISSIONS,
      analyticsConsent: true,
      name,
      isActive: true,
      loginCount: 0,
      createdAt: now,
      updatedAt: now,
    });

    await audit.insertOne({
      actorUserId: null,
      actorEmail: 'cli:seed-admin',
      action: 'ADMIN_SEEDED',
      targetUserId: res.insertedId,
      details: { email, role },
      ipAddress: '127.0.0.1',
      userAgent: 'seed-admin.js',
      timestamp: now,
    });

    console.log(`Seeded new '${role}' account: ${email} (_id=${res.insertedId})`);
  } finally {
    await client.close();
  }
}

seedAdmin().catch((err) => {
  console.error('Admin seeding failed:', err);
  process.exit(1);
});
