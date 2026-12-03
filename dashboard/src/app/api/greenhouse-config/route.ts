import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { getDb } from '@/app/lib/db';
import { requireUserConfigQuery } from '@/app/lib/userSearchConfig';
import { DEFAULT_SEARCH_CONFIG } from '@/types/configs';

// Only used when MongoDB is unavailable (single-user local mode)
const configFilePath = path.join(process.cwd(), '..', 'greenhouse_config.json');

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const db = await getDb();
    if (db) {
      const { query, errorResponse } = await requireUserConfigQuery(request);
      if (errorResponse) return errorResponse;

      const doc = await db.collection('user_search_configs').findOne(query);
      return NextResponse.json(doc?.providers?.greenhouse || DEFAULT_SEARCH_CONFIG.providers.greenhouse);
    }

    if (!fs.existsSync(configFilePath)) {
      return NextResponse.json(DEFAULT_SEARCH_CONFIG.providers.greenhouse);
    }
    const data = fs.readFileSync(configFilePath, 'utf8');
    return NextResponse.json(JSON.parse(data));
  } catch (error) {
    console.error("Error reading greenhouse config:", error);
    return NextResponse.json({ error: "Failed to read config" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const db = await getDb();
    if (db) {
      const { query, errorResponse } = await requireUserConfigQuery(request);
      if (errorResponse) return errorResponse;

      const config = await request.json();
      await db.collection('user_search_configs').updateOne(
        query,
        { $set: { 'providers.greenhouse': config, updatedAt: new Date() } },
        { upsert: true }
      );
      return NextResponse.json({ success: true, config });
    }

    const config = await request.json();
    fs.writeFileSync(configFilePath, JSON.stringify(config, null, 2), 'utf8');
    return NextResponse.json({ success: true, config });
  } catch (error) {
    console.error("Error writing greenhouse config:", error);
    return NextResponse.json({ error: "Failed to write config" }, { status: 500 });
  }
}
