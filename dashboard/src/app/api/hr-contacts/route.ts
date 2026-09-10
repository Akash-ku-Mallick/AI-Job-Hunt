import { NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getDb } from '@/app/lib/db';
import { getAuthUser } from '@/app/lib/auth';

export async function GET(request: Request) {
  try {
    const authUser = await getAuthUser(request);
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search') || '';
    const company = searchParams.get('company') || '';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.max(1, Math.min(200, parseInt(searchParams.get('limit') || '20', 10)));

    const db = await getDb();
    if (!db) {
      return NextResponse.json({
        contacts: [],
        dbConnected: false,
        pagination: { page: 1, limit, total: 0, totalPages: 1 },
        stats: { totalProspects: 0, enrichedCompanies: 0 }
      });
    }

    const query: any = {};
    if (authUser) {
      query.userId = new ObjectId(authUser.userId);
    }

    if (company) {
      query.company_name = { $regex: company, $options: 'i' };
    }
    if (search) {
      query.$or = [
        { firstName: { $regex: search, $options: 'i' } },
        { lastName: { $regex: search, $options: 'i' } },
        { company_name: { $regex: search, $options: 'i' } },
        { job_title: { $regex: search, $options: 'i' } },
        { occupation: { $regex: search, $options: 'i' } },
        { proEmail: { $regex: search, $options: 'i' } },
        { linkedinEmail: { $regex: search, $options: 'i' } }
      ];
    }

    const collection = db.collection('hr_contacts');
    const total = await collection.countDocuments(query);
    const userScope = authUser ? { userId: new ObjectId(authUser.userId) } : {};
    const totalAllContacts = await collection.countDocuments(userScope);
    const distinctCompanies = await collection.distinct('company_name', { ...userScope, company_name: { $exists: true, $ne: '' } });
    
    const totalPages = Math.ceil(total / limit) || 1;
    const skip = (page - 1) * limit;

    const contacts = await collection
      .find(query)
      .sort({ updated_at: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .toArray();

    return NextResponse.json({
      contacts,
      dbConnected: true,
      pagination: {
        page,
        limit,
        total,
        totalPages
      },
      stats: {
        totalProspects: totalAllContacts,
        enrichedCompanies: distinctCompanies.length
      }
    });
  } catch (error: any) {
    console.error("Error fetching HR contacts:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch HR contacts" }, { status: 500 });
  }
}
