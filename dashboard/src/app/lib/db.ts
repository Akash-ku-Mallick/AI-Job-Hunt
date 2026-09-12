import { MongoClient } from 'mongodb';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';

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
    connectTimeoutMS: 15000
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
      throw err;
    }
  );
}

export function getClientPromise(): Promise<MongoClient> {
  if (process.env.NODE_ENV === 'development') {
    if (!global._mongoClientPromise) {
      global._mongoClientPromise = createClientPromise();
    }
    return global._mongoClientPromise;
  }
  return createClientPromise();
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
