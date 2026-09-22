import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { getAuthUser } from '@/app/lib/auth';
import { ObjectId } from 'mongodb';
import { DEFAULT_SEARCH_CONFIG, UserSearchConfig } from '@/types/configs';

async function resolveUserContext(request: Request, db: any): Promise<{ userId: ObjectId | null; email?: string }> {
  const authUser = await getAuthUser(request);
  if (authUser?.userId) {
    try {
      return { userId: new ObjectId(authUser.userId), email: authUser.email };
    } catch {
      // Invalid ObjectId string
    }
  }

  // Fallback to primary registered user in DB
  if (db) {
    const primary = await db.collection('users').findOne({}, { projection: { _id: 1, email: 1 } });
    if (primary?._id) {
      return { userId: primary._id, email: primary.email };
    }
  }

  return { userId: null };
}

export async function GET(request: Request) {
  try {
    const db = await getDb();
    if (!db) {
      return NextResponse.json(DEFAULT_SEARCH_CONFIG);
    }

    const { userId } = await resolveUserContext(request, db);
    const query = userId ? { userId } : { isDefault: true };

    const coll = db.collection('user_search_configs');
    let doc = await coll.findOne(query);

    if (!doc) {
      // Seed default config for this user in MongoDB
      const newConfig: any = {
        ...DEFAULT_SEARCH_CONFIG,
        ...(userId ? { userId } : { isDefault: true }),
        updatedAt: new Date(),
        createdAt: new Date(),
      };
      const res = await coll.insertOne(newConfig);
      newConfig._id = res.insertedId;
      doc = newConfig;
    }

    return NextResponse.json(doc);
  } catch (error: any) {
    console.error('Error fetching user search config:', error);
    return NextResponse.json({ error: 'Failed to retrieve configuration', details: error?.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: 'Database connection unavailable' }, { status: 503 });
    }

    const { userId } = await resolveUserContext(request, db);
    const body = await request.json();

    const coll = db.collection('user_search_configs');
    const query = userId ? { userId } : { isDefault: true };

    const updateFields: any = {
      updatedAt: new Date(),
    };

    if (body.selectedSources) {
      updateFields.selectedSources = body.selectedSources;
    }
    if (typeof body.autoApply === 'boolean') {
      updateFields.autoApply = body.autoApply;
    }
    if (body.providers) {
      // Deep merge or update providers
      for (const [key, val] of Object.entries(body.providers)) {
        updateFields[`providers.${key}`] = val;
      }
    }

    const result = await coll.findOneAndUpdate(
      query,
      {
        $set: updateFields,
        $setOnInsert: {
          ...(userId ? { userId } : { isDefault: true }),
          createdAt: new Date(),
          ...(!body.selectedSources ? { selectedSources: DEFAULT_SEARCH_CONFIG.selectedSources } : {}),
          ...(typeof body.autoApply !== 'boolean' ? { autoApply: DEFAULT_SEARCH_CONFIG.autoApply } : {}),
        }
      },
      { upsert: true, returnDocument: 'after' }
    );

    const updatedDoc = result || (await coll.findOne(query));
    return NextResponse.json({ success: true, config: updatedDoc });
  } catch (error: any) {
    console.error('Error updating user search config:', error);
    return NextResponse.json({ error: 'Failed to save configuration', details: error?.message }, { status: 500 });
  }
}
