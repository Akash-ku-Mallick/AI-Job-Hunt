import { NextResponse } from 'next/server';
import { GoogleSpreadsheet } from 'google-spreadsheet';
import { JWT } from 'google-auth-library';
import path from 'path';
import fs from 'fs';

const SHEET_ID = "1PhuLOU0Vrsq3OmyD0o1dVWSAGLPZpIDR80mUHvXij8k";

interface SheetRequestBody {
  jobTitle: string;
  company: string;
  status: string;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { jobTitle, company, status } = body as SheetRequestBody;

    const credsPath = path.join(process.cwd(), '..', 'service_account.json');
    if (!fs.existsSync(credsPath)) {
      return NextResponse.json({ error: "service_account.json not found in root directory." }, { status: 500 });
    }

    const creds = JSON.parse(fs.readFileSync(credsPath, 'utf8'));

    const serviceAccountAuth = new JWT({
      email: creds.client_email,
      key: creds.private_key,
      scopes: [
        'https://www.googleapis.com/auth/spreadsheets',
      ],
    });

    const doc = new GoogleSpreadsheet(SHEET_ID, serviceAccountAuth);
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
