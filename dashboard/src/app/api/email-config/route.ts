import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const configFilePath = path.join(process.cwd(), '..', 'email_config.json');

export async function GET() {
  try {
    if (!fs.existsSync(configFilePath)) {
      return NextResponse.json({
        provider: "Gmail",
        host: "smtp.gmail.com",
        port: "587",
        email: "",
        password: ""
      });
    }
    const data = fs.readFileSync(configFilePath, 'utf8');
    return NextResponse.json(JSON.parse(data));
  } catch (error) {
    console.error("Error reading email config:", error);
    return NextResponse.json({ error: "Failed to read config" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const config = await request.json();
    fs.writeFileSync(configFilePath, JSON.stringify(config, null, 2), 'utf8');
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error writing email config:", error);
    return NextResponse.json({ error: "Failed to write config" }, { status: 500 });
  }
}
