import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const configFilePath = path.join(process.cwd(), '..', 'hirist_config.json');

export async function GET() {
  try {
    if (!fs.existsSync(configFilePath)) {
      return NextResponse.json({
        role: "Full Stack Developer",
        location: "Gurgaon/Gurugram",
        minexp: "2",
        maxexp: "3",
        posting: "3",
        workMode: "All",
        customUrl: "https://www.hirist.tech/c/full-stack-jobs?ref=homepagecat&minexp=2&maxexp=3&loc=Bangalore_Bhubaneshwar_Chandigarh_Gurgaon%2FGurugram&posting=3",
        salaryMin: "1200000",
        salaryCurrency: "INR",
        salaryPeriod: "Yearly",
        customInstructions: "Prioritize Next.js, MERN, React Native, and AI integrations (LLM, RAG). Ignore Angular/.NET.",
        minScore: 75,
        llmModel: "llama-3.1-8b-instant"
      });
    }
    const data = fs.readFileSync(configFilePath, 'utf8');
    return NextResponse.json(JSON.parse(data));
  } catch (error) {
    console.error("Error reading hirist config:", error);
    return NextResponse.json({ error: "Failed to read config" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const config = await request.json();
    fs.writeFileSync(configFilePath, JSON.stringify(config, null, 2), 'utf8');
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error writing hirist config:", error);
    return NextResponse.json({ error: "Failed to write config" }, { status: 500 });
  }
}
