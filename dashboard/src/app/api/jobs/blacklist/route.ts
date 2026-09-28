import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { getDb } from '@/app/lib/db';
import { ObjectId } from 'mongodb';
import fs from 'fs';
import path from 'path';

function normalizeCompany(name: string): string {
  if (!name) return '';
  let clean = name.replace(/[\(\)\,\.\-\_]/g, ' ');
  clean = clean.replace(/\b(pvt|ltd|limited|inc|llc|corp|corporation|private|group|services|solutions|technologies|technology|india|foundation|international)\b/gi, '');
  return clean.replace(/\s+/g, ' ').trim().toLowerCase();
}

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: "Database not connected" }, { status: 500 });
    }

    const blacklist = await db.collection('blacklisted_companies')
      .find({})
      .sort({ created_at: -1 })
      .toArray();

    // Map _id to string for Next.js JSON compatibility
    const formattedBlacklist = blacklist.map(item => ({
      ...item,
      _id: item._id.toString()
    }));

    return NextResponse.json({ success: true, blacklist: formattedBlacklist });
  } catch (error: any) {
    console.error("Error retrieving blacklisted companies:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch blacklist" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const { companyName } = await request.json();

    if (!companyName) {
      return NextResponse.json({ error: "Company name is required" }, { status: 400 });
    }

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: "Database not connected" }, { status: 500 });
    }

    const normalizedCompany = normalizeCompany(companyName);

    // 1. Insert into blacklisted_companies collection
    await db.collection('blacklisted_companies').updateOne(
      { normalized_company: normalizedCompany },
      {
        $set: {
          company_name: companyName,
          normalized_company: normalizedCompany,
          created_at: new Date()
        }
      },
      { upsert: true }
    );

    console.log(`Blacklisted company: ${companyName} (${normalizedCompany})`);

    // 2. Delete all matching jobs in MongoDB
    const deleteResult = await db.collection('jobs').deleteMany({
      $or: [
        { normalized_company: normalizedCompany },
        { Company: { $regex: `^${companyName}$`, $options: 'i' } }
      ]
    });

    console.log(`Deleted ${deleteResult.deletedCount} jobs from MongoDB matching company.`);

    // 3. Sync deletions with frontend_jobs.json
    const jobsPath = path.join(process.cwd(), '..', 'frontend_jobs.json');
    if (fs.existsSync(jobsPath)) {
      try {
        const fileContent = fs.readFileSync(jobsPath, 'utf8');
        const jobs = JSON.parse(fileContent);
        
        const filteredJobs = jobs.filter((j: any) => {
          const jComp = j.Company || j.company || "";
          return normalizeCompany(jComp) !== normalizedCompany;
        });

        fs.writeFileSync(jobsPath, JSON.stringify(filteredJobs, null, 2), 'utf8');
        console.log(`Deleted jobs from frontend_jobs.json. Remaining: ${filteredJobs.length}`);
      } catch (fileErr) {
        console.error("Failed to sync blacklist deletion to frontend_jobs.json:", fileErr);
      }
    }

    // 4. Log activity
    await db.collection('activity_logs').insertOne({
      type: "COMPANY_BLACKLISTED",
      title: `Blacklisted: ${companyName}`,
      description: `Flagged ${companyName} to be excluded from all future scraping runs. Purged associated jobs.`,
      metadata: {
        company: companyName,
        normalizedCompany: normalizedCompany
      },
      color: "rose",
      timestamp: new Date(),
      date_str: new Date().toISOString().split('T')[0]
    });

    return NextResponse.json({
      success: true,
      message: `Company '${companyName}' successfully blacklisted and jobs purged.`,
      deletedCount: deleteResult.deletedCount
    });
  } catch (error: any) {
    console.error("Error blacklisting company:", error);
    return NextResponse.json({ error: error.message || "Failed to blacklist company" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const normalizedCompany = searchParams.get('normalizedCompany');

    if (!id && !normalizedCompany) {
      return NextResponse.json({ error: "Company ID or normalizedCompany name is required" }, { status: 400 });
    }

    const db = await getDb();
    if (!db) {
      return NextResponse.json({ error: "Database not connected" }, { status: 500 });
    }

    // 1. Fetch details before deletion
    let companyToDelete: any = null;
    if (id && ObjectId.isValid(id)) {
      companyToDelete = await db.collection('blacklisted_companies').findOne({ _id: new ObjectId(id) });
    } else if (normalizedCompany) {
      companyToDelete = await db.collection('blacklisted_companies').findOne({ normalized_company: normalizedCompany });
    }

    if (!companyToDelete) {
      return NextResponse.json({ error: "Company not found in blacklist" }, { status: 404 });
    }

    const targetCompanyName = companyToDelete.company_name;
    const targetNormalized = companyToDelete.normalized_company;

    // 2. Delete document
    let deleteResult;
    if (id && ObjectId.isValid(id)) {
      deleteResult = await db.collection('blacklisted_companies').deleteOne({ _id: new ObjectId(id) });
    } else {
      deleteResult = await db.collection('blacklisted_companies').deleteOne({ normalized_company: targetNormalized });
    }

    // 3. Log activity
    await db.collection('activity_logs').insertOne({
      type: "COMPANY_UNBLACKLISTED",
      title: `Unblacklisted: ${targetCompanyName}`,
      description: `Removed ${targetCompanyName} from the blacklist. Future scrapes will process this company again.`,
      metadata: {
        company: targetCompanyName,
        normalizedCompany: targetNormalized
      },
      color: "indigo",
      timestamp: new Date(),
      date_str: new Date().toISOString().split('T')[0]
    });

    return NextResponse.json({
      success: true,
      message: `Company '${targetCompanyName}' successfully removed from blacklist.`,
      deletedCount: deleteResult.deletedCount
    });
  } catch (error: any) {
    console.error("Error unblacklisting company:", error);
    return NextResponse.json({ error: error.message || "Failed to unblacklist company" }, { status: 500 });
  }
}
