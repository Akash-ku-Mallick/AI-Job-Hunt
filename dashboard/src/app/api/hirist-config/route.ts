import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { getDb } from '@/app/lib/db';
import { getAuthUser } from '@/app/lib/auth';
import { ObjectId } from 'mongodb';
import { DEFAULT_SEARCH_CONFIG } from '@/types/configs';

const configFilePath = path.join(process.cwd(), '..', 'hirist_config.json');

export async function GET(request: Request) {
  try {
    const db = await getDb();
    if (db) {
      const authUser = await getAuthUser(request);
      let query: any = { isDefault: true };
      if (authUser?.userId) {
        try { query = { userId: new ObjectId(authUser.userId) }; } catch {}
      } else {
        const primary = await db.collection('users').findOne({}, { projection: { _id: 1 } });
        if (primary?._id) query = { userId: primary._id };
      }

      const doc = await db.collection('user_search_configs').findOne(query);
      if (doc?.providers?.hirist) {
        return NextResponse.json(doc.providers.hirist);
      }
    }

    if (!fs.existsSync(configFilePath)) {
      return NextResponse.json(DEFAULT_SEARCH_CONFIG.providers.hirist);
    }
    const data = fs.readFileSync(configFilePath, 'utf8');
    return NextResponse.json(JSON.parse(data));
  } catch (error) {
    console.error("Error reading hirist config:", error);
    return NextResponse.json({ error: "Failed to read config" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const config = await request.json();
    fs.writeFileSync(configFilePath, JSON.stringify(config, null, 2), 'utf8');

    const db = await getDb();
    if (db) {
      const authUser = await getAuthUser(request);
      let query: any = { isDefault: true };
      if (authUser?.userId) {
        try { query = { userId: new ObjectId(authUser.userId) }; } catch {}
      } else {
        const primary = await db.collection('users').findOne({}, { projection: { _id: 1 } });
        if (primary?._id) query = { userId: primary._id };
      }
      await db.collection('user_search_configs').updateOne(
        query,
        { $set: { 'providers.hirist': config, updatedAt: new Date() } },
        { upsert: true }
      );
    }

    return NextResponse.json({ success: true, config });
  } catch (error) {
    console.error("Error writing hirist config:", error);
    return NextResponse.json({ error: "Failed to write config" }, { status: 500 });
  }
}
