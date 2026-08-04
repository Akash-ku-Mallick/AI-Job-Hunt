import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const jobsFilePath = path.join(process.cwd(), '..', 'frontend_jobs.json');

export async function GET() {
  try {
    if (!fs.existsSync(jobsFilePath)) {
      return NextResponse.json([]);
    }
    const data = fs.readFileSync(jobsFilePath, 'utf8');
    return NextResponse.json(JSON.parse(data));
  } catch (error) {
    console.error("Error reading jobs:", error);
    return NextResponse.json({ error: "Failed to read jobs" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const jobs = await request.json();
    fs.writeFileSync(jobsFilePath, JSON.stringify(jobs, null, 2), 'utf8');
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error writing jobs:", error);
    return NextResponse.json({ error: "Failed to write jobs" }, { status: 500 });
  }
}
