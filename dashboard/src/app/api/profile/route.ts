import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const configFilePath = path.join(process.cwd(), '..', 'profile_config.json');

export async function GET() {
  try {
    if (!fs.existsSync(configFilePath)) {
      // Return default empty profile if not configured yet
      return NextResponse.json({
        name: "",
        email: "",
        phone: "",
        location: "",
        linkedin: "",
        github: ""
      });
    }

    const fileContents = fs.readFileSync(configFilePath, 'utf8');
    const data = JSON.parse(fileContents);
    return NextResponse.json(data);
  } catch (error) {
    console.error('Error reading profile config:', error);
    return NextResponse.json({ error: 'Failed to read profile configuration' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const data = await request.json();
    fs.writeFileSync(configFilePath, JSON.stringify(data, null, 2), 'utf8');
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error writing profile config:', error);
    return NextResponse.json({ error: 'Failed to save profile configuration' }, { status: 500 });
  }
}
