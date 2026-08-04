import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const configFilePath = path.join(process.cwd(), '..', 'linkedin_config.json');

export async function GET() {
  try {
    if (!fs.existsSync(configFilePath)) {
      // Return defaults if not found
      return NextResponse.json({
        role: "Frontend Engineer",
        location: "Remote",
        salaryMin: "100000",
        salaryCurrency: "USD",
        salaryPeriod: "Yearly",
        workMode: "Remote",
        customInstructions: "",
        minScore: 80,
        llmModel: "llama3.2"
      });
    }
    const data = fs.readFileSync(configFilePath, 'utf8');
    return NextResponse.json(JSON.parse(data));
  } catch (error) {
    console.error("Error reading linkedin config:", error);
    return NextResponse.json({ error: "Failed to read config" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const config = await request.json();
    fs.writeFileSync(configFilePath, JSON.stringify(config, null, 2), 'utf8');
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error writing linkedin config:", error);
    return NextResponse.json({ error: "Failed to write config" }, { status: 500 });
  }
}
