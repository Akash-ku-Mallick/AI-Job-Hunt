import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const configFilePath = path.join(process.cwd(), '..', 'naukri_config.json');

export async function GET() {
  try {
    if (!fs.existsSync(configFilePath)) {
      return NextResponse.json({
        role: "Full Stack Developer, Full Stack Development, Java Full Stack",
        location: "Mohali, Noida, Gurgaon, Delhi NCR",
        experience: "3",
        jobAge: "3",
        workMode: "All",
        customUrl: "https://www.naukri.com/fullstack-developer-fullstack-development-java-fullstack-jobs-in-mohali?k=fullstack%20developer%2C%20fullstack%20development%2C%20java%20fullstack&l=mohali%2C%20noida&nignbevent_src=jobsearchDeskGNB&experience=3",
        salaryMin: "1000000",
        salaryCurrency: "INR",
        salaryPeriod: "Yearly",
        customInstructions: "Prioritize Full Stack roles with React, Next.js, Node.js or Java Fullstack. Check AI integrations (LLM, RAG).",
        minScore: 75,
        llmModel: "llama-3.1-8b-instant"
      });
    }
    const data = fs.readFileSync(configFilePath, 'utf8');
    return NextResponse.json(JSON.parse(data));
  } catch (error) {
    console.error("Error reading naukri config:", error);
    return NextResponse.json({ error: "Failed to read config" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const config = await request.json();
    fs.writeFileSync(configFilePath, JSON.stringify(config, null, 2), 'utf8');
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error writing naukri config:", error);
    return NextResponse.json({ error: "Failed to write config" }, { status: 500 });
  }
}
