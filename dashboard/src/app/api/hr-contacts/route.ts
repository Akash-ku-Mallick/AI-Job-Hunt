import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import fs from 'fs';
import path from 'path';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search') || '';
    const company = searchParams.get('company') || '';

    const db = await getDb();
    if (!db) {
      // Fallback: load from outputs/Reformed_Gurugram.csv if available
      return NextResponse.json({ contacts: [], dbConnected: false });
    }

    const query: any = {};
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
      ];
    }

    const contacts = await db.collection('hr_contacts').find(query).limit(500).toArray();
    return NextResponse.json({ contacts, dbConnected: true, total: contacts.length });
  } catch (error: any) {
    console.error("Error fetching HR contacts:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch HR contacts" }, { status: 500 });
  }
}
