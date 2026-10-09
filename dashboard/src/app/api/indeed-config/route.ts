import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { getDb } from '@/app/lib/db';
import { requireUserConfigQuery } from '@/app/lib/userSearchConfig';
import { DEFAULT_SEARCH_CONFIG } from '@/types/configs';

// Only used when MongoDB is unavailable (single-user local mode)
const configFilePath = path.join(process.cwd(), '..', 'indeed_config.json');

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

// Cleans the posted per-location search targets (Indeed searches one location at a time).
// Rows with neither role nor location are dropped; top-level role/location mirror the first target
// so older readers of the flat fields keep working.
function normalizeIndeedConfig(config: any) {
  if (!config || typeof config !== 'object' || !Array.isArray(config.searches)) return config;
  const searches = config.searches
    .filter((s: any) => s && typeof s === 'object' && (str(s.role) || str(s.location)))
    .map((s: any) => ({
      role: str(s.role),
      location: str(s.location),
      workMode: str(s.workMode) || 'Remote',
      salaryMin: str(s.salaryMin),
      salaryCurrency: str(s.salaryCurrency) || 'INR',
      salaryPeriod: str(s.salaryPeriod) || 'Monthly',
      customInstructions: typeof s.customInstructions === 'string' ? s.customInstructions : '',
      ...(str(s.llmModel) ? { llmModel: str(s.llmModel) } : {}),
    }));
  const first = searches[0];
  return {
    ...config,
    searches,
    ...(first ? { role: first.role, location: first.location } : {}),
  };
}

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const db = await getDb();
    if (db) {
      const { query, errorResponse } = await requireUserConfigQuery(request);
      if (errorResponse) return errorResponse;

      const doc = await db.collection('user_search_configs').findOne(query);
      return NextResponse.json(doc?.providers?.indeed || DEFAULT_SEARCH_CONFIG.providers.indeed);
    }

    if (!fs.existsSync(configFilePath)) {
      return NextResponse.json(DEFAULT_SEARCH_CONFIG.providers.indeed);
    }
    const data = fs.readFileSync(configFilePath, 'utf8');
    return NextResponse.json(JSON.parse(data));
  } catch (error) {
    console.error("Error reading indeed config:", error);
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

      const config = normalizeIndeedConfig(await request.json());
      await db.collection('user_search_configs').updateOne(
        query,
        { $set: { 'providers.indeed': config, updatedAt: new Date() } },
        { upsert: true }
      );
      return NextResponse.json({ success: true, config });
    }

    const config = normalizeIndeedConfig(await request.json());
    fs.writeFileSync(configFilePath, JSON.stringify(config, null, 2), 'utf8');
    return NextResponse.json({ success: true, config });
  } catch (error) {
    console.error("Error writing indeed config:", error);
    return NextResponse.json({ error: "Failed to write config" }, { status: 500 });
  }
}
