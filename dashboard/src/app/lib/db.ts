import { MongoClient } from 'mongodb';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import dns from 'dns';

// Ensure Node.js uses reliable DNS resolvers (Google + Cloudflare) and prioritizes IPv4 over IPv6
// Wi-Fi routers & virtual network adapters (e.g. OpenVPN/Wintun) often fail IPv6 DNS SRV queries (_mongodb._tcp)
// causing querySrv ECONNREFUSED when resolving MongoDB Atlas clusters.
try {
  if (typeof (dns as any).setDefaultResultOrder === 'function') {
    (dns as any).setDefaultResultOrder('ipv4first');
  }
  dns.setServers(['8.8.8.8', '1.1.1.1', '8.8.4.4']);
} catch (dnsErr) {
  // If setServers is restricted or fails, proceed with system defaults
}

// Ensure .env is loaded from workspace root or current directory
const possibleEnvPaths = [
  path.join(process.cwd(), '.env'),
  path.join(process.cwd(), '..', '.env'),
  path.join(__dirname, '..', '..', '..', '.env'),
  path.join(__dirname, '..', '..', '..', '..', '.env')
];

for (const p of possibleEnvPaths) {
  if (fs.existsSync(p)) {
    dotenv.config({ path: p });
  }
}

declare global {
  var _mongoClientPromise: Promise<MongoClient> | undefined;
  var _lastMongoError: Error | null | undefined;
}

function getMongoUri(): string {
  return (process.env.MONGODB_URI || '').trim() || 'mongodb://localhost:27017/job_hunt_db';
}

function getDbName(): string {
  return (process.env.MONGODB_DB_NAME || '').trim() || 'job_hunt_db';
}

function createClientPromise(): Promise<MongoClient> {
  const uri = getMongoUri();
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 15000, // 15 seconds allows for cold TLS handshake & DNS SRV lookups
    connectTimeoutMS: 15000,
    socketTimeoutMS: 45000,
    maxIdleTimeMS: 60000,
    retryWrites: true,
    retryReads: true
  });

  return client.connect().then(
    (c) => {
      global._lastMongoError = null;
      return c;
    },
    (err) => {
      global._lastMongoError = err;
      // Clear cached promise on failure so next request retries instead of being stuck permanently
      global._mongoClientPromise = undefined;
      client.close().catch(() => {});
      throw err;
    }
  );
}

export function getClientPromise(): Promise<MongoClient> {
  // Reuse a single cached MongoClient connection across requests in every
  // environment (not just development). Previously this only cached in dev
  // and called `createClientPromise()` - opening a brand new TCP/TLS
  // connection to Atlas - on every single request in production, which was
  // adding ~2s of connection-setup latency to every "trivial" authed GET.
  if (!global._mongoClientPromise) {
    global._mongoClientPromise = createClientPromise();
  }
  return global._mongoClientPromise;
}

export async function getDb() {
  try {
    const connectedClient = await getClientPromise();
    return connectedClient.db(getDbName());
  } catch (error: any) {
    global._lastMongoError = error;
    console.warn(`[MongoDB Warning] Could not connect to database: ${error?.message || error}. Falling back to offline mode.`);
    return null;
  }
}

export function getLastMongoError(): Error | null {
  return global._lastMongoError || null;
}
