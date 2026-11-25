import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const db = await getDb();
    if (!db) {
      return NextResponse.json(
        { error: 'Could not connect to MongoDB database.' },
        { status: 500 }
      );
    }

    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search')?.trim() || '';
    const category = searchParams.get('category') || '';
    const userStatusFilter = searchParams.get('user_status') || '';
    const automationStatusFilter = searchParams.get('automation_status') || '';

    const portalsColl = db.collection('portals');
    const integrationsColl = db.collection('user_integrations');

    const authUser = await (await import('@/app/lib/auth')).getAuthUser(request);
    const userIntegrationFilter = authUser ? { userId: new (await import('mongodb')).ObjectId(authUser.userId) } : {};

    // 1. Fetch user integrations map
    const userIntegrationsList = await integrationsColl.find(userIntegrationFilter).toArray();
    const integrationMap = new Map<string, any>();
    userIntegrationsList.forEach((item) => {
      integrationMap.set(item.portal_id, item);
    });

    // 2. Build portal query filter
    const queryFilter: any = {};
    if (search) {
      queryFilter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { domain: { $regex: search, $options: 'i' } },
        { category: { $regex: search, $options: 'i' } },
        { ats_type: { $regex: search, $options: 'i' } }
      ];
    }
    if (category && category !== 'All') {
      queryFilter.category = category;
    }
    if (automationStatusFilter && automationStatusFilter !== 'All') {
      queryFilter.automation_status = automationStatusFilter;
    }

    // 3. Fetch portals from MongoDB
    const rawPortals = await portalsColl.find(queryFilter).sort({ index_num: 1 }).toArray();

    // 4. Merge portal details with user integration status & credentials
    let portals = rawPortals.map((p) => {
      const userRecord = integrationMap.get(p.portal_id);
      return {
        _id: p._id.toString(),
        portal_id: p.portal_id,
        index_num: p.index_num,
        name: p.name,
        url: p.url,
        domain: p.domain,
        category: p.category || 'Other / Miscellaneous',
        ats_type: p.ats_type || 'CUSTOM',
        automation_status: p.automation_status || 'MANUAL_GUIDED',
        user_status: userRecord?.user_status || 'NOT_SIGNED_UP',
        auth_type: userRecord?.auth_type || (userRecord?.oauth_provider ? 'OAUTH' : (userRecord?.password ? 'CREDENTIALS' : '')),
        oauth_provider: userRecord?.oauth_provider || '',
        oauth_available: Boolean(p.oauth_available || userRecord?.oauth_available),
        oauth_options: p.oauth_options || userRecord?.oauth_options || [],
        last_ats_url: p.last_ats_url || '',
        email_used: userRecord?.email_used || '',
        username: userRecord?.username || '',
        password: userRecord?.password || '',
        notes: userRecord?.notes || '',
        signed_up_at: userRecord?.signed_up_at || null,
        updated_at: userRecord?.updated_at || p.updated_at
      };
    });

    // 5. Apply user_status filter if specified
    if (userStatusFilter && userStatusFilter !== 'All') {
      portals = portals.filter((p) => p.user_status === userStatusFilter);
    }

    // 6. Compute statistics over all portals in DB
    const allRawPortals = await portalsColl.find({}).toArray();
    let totalSignedUp = 0;
    let totalAutomated = 0;
    const categoryCounts: Record<string, number> = {};

    allRawPortals.forEach((p) => {
      const uRec = integrationMap.get(p.portal_id);
      const isSignedUp = uRec?.user_status === 'SIGNED_UP' || uRec?.user_status === 'CREDENTIALS_SAVED';
      if (isSignedUp) totalSignedUp++;
      if (p.automation_status === 'FULLY_AUTOMATED' || p.automation_status === 'SEMI_AUTOMATED') {
        totalAutomated++;
      }
      const cat = p.category || 'Other / Miscellaneous';
      categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
    });

    const stats = {
      total_portals: allRawPortals.length,
      signed_up_count: totalSignedUp,
      automated_count: totalAutomated,
      pending_count: allRawPortals.length - totalSignedUp,
      category_counts: categoryCounts
    };

    return NextResponse.json({
      success: true,
      count: portals.length,
      stats,
      portals
    });
  } catch (error: any) {
    console.error('Error fetching portals from MongoDB:', error);
    return NextResponse.json(
      { error: 'Failed to query portals from MongoDB: ' + error.message },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const db = await getDb();
    if (!db) {
      return NextResponse.json(
        { error: 'Could not connect to MongoDB database.' },
        { status: 500 }
      );
    }

    const body = await request.json();
    const { portal_id, user_status, email_used, username, password, notes, auth_type, oauth_provider } = body;

    if (!portal_id || !user_status) {
      return NextResponse.json(
        { error: 'Missing required fields: portal_id and user_status.' },
        { status: 400 }
      );
    }

    const integrationsColl = db.collection('user_integrations');
    const authUser = await (await import('@/app/lib/auth')).getAuthUser(request);
    const userIdObj = authUser ? new (await import('mongodb')).ObjectId(authUser.userId) : undefined;
    const lookupQuery: any = { portal_id };
    if (userIdObj) {
      lookupQuery.userId = userIdObj;
    }
    const existing = await integrationsColl.findOne(lookupQuery);

    const updateDoc: any = {
      portal_id,
      user_status,
      email_used: email_used || '',
      username: username || '',
      password: password || '',
      notes: notes || '',
      updated_at: new Date()
    };

    if (userIdObj) {
      updateDoc.userId = userIdObj;
    }

    if (auth_type) {
      updateDoc.auth_type = auth_type;
    }
    if (oauth_provider) {
      updateDoc.oauth_provider = oauth_provider;
    }

    if (user_status === 'SIGNED_UP' || user_status === 'CREDENTIALS_SAVED') {
      updateDoc.signed_up_at = existing?.signed_up_at || new Date();
    } else {
      updateDoc.signed_up_at = null;
    }

    await integrationsColl.updateOne(
      lookupQuery,
      { $set: updateDoc },
      { upsert: true }
    );

    return NextResponse.json({
      success: true,
      message: `Updated account status for ${portal_id} to ${user_status}`,
      integration: updateDoc
    });
  } catch (error: any) {
    console.error('Error updating user integration in MongoDB:', error);
    return NextResponse.json(
      { error: 'Failed to update portal user status in MongoDB: ' + error.message },
      { status: 500 }
    );
  }
}
