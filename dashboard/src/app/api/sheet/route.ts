import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from 'next/server';
import { GoogleSpreadsheet } from 'google-spreadsheet';
import { JWT } from 'google-auth-library';
import path from 'path';
import fs from 'fs';

function getSheetId(): string {
  const fallback = "1PhuLOU0Vrsq3OmyD0o1dVWSAGLPZpIDR80mUHvXij8k";
  const raw = process.env.GOOGLE_SHEET_ID || process.env.GOOGLE_SHEET_URL || fallback;
  const match = raw.match(/\/d\/([a-zA-Z0-9-_]+)/);
  if (match) return match[1];
  return raw.trim();
}

interface SheetRequestBody {
  jobTitle: string;
  company: string;
  status: string;
}

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const body = await request.json();
    const { jobTitle, company, status } = body as SheetRequestBody;
    const sheetId = getSheetId();

    let creds: any = null;

    if (process.env.GOOGLE_SHEET_CREDENTIALS_JSON) {
      try {
        creds = JSON.parse(process.env.GOOGLE_SHEET_CREDENTIALS_JSON);
      } catch (e) {
        console.error("Error parsing GOOGLE_SHEET_CREDENTIALS_JSON:", e);
      }
    }

    if (!creds) {
      const candidates = [
        process.env.GOOGLE_SHEET_CREDENTIALS_FILE,
        path.join(process.cwd(), '..', process.env.GOOGLE_SHEET_CREDENTIALS_FILE || ''),
        path.join(process.cwd(), '..', 'service_account.json'),
        path.join(process.cwd(), '..', 'credentials.json'),
        path.join(process.cwd(), 'service_account.json'),
      ].filter(Boolean) as string[];

      for (const p of candidates) {
        if (fs.existsSync(p)) {
          creds = JSON.parse(fs.readFileSync(p, 'utf8'));
          break;
        }
      }
    }

    if (!creds || !creds.client_email || !creds.private_key) {
      return NextResponse.json({ error: "Google Sheets credentials file (service_account.json) or GOOGLE_SHEET_CREDENTIALS_JSON not found." }, { status: 500 });
    }

    const serviceAccountAuth = new JWT({
      email: creds.client_email,
      key: creds.private_key,
      scopes: [
        'https://www.googleapis.com/auth/spreadsheets',
      ],
    });

    const doc = new GoogleSpreadsheet(sheetId, serviceAccountAuth);
    await doc.loadInfo(); 
    
    const sheet = doc.sheetsByIndex[0];
    const rows = await sheet.getRows();

    let found = false;
    for (const row of rows) {
      if (row.get('Job Title') === jobTitle && row.get('Company Name') === company) {
        row.set('Application Status', status);
        await row.save();
        found = true;
        break;
      }
    }

    if (!found) {
      // If it doesn't exist, we add it, though normally Python adds it first
      await sheet.addRow({
        'Job Title': jobTitle,
        'Company Name': company,
        'Application Status': status,
        'Application Date': new Date().toISOString().split('T')[0]
      });
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error("Sheet error:", error);
    const errorMessage = error instanceof Error ? error.message : "An unknown error occurred";
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}
