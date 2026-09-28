import { requireAuth } from '@/app/lib/auth';
import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const { customUrl } = await request.json();
    
    // We'll save the customUrl into linkedin_config.json so the python script can pick it up
    const configPath = path.join(process.cwd(), "..", "linkedin_config.json");
    
    let config: any = {};
    if (fs.existsSync(configPath)) {
      config = JSON.parse(fs.readFileSync(configPath, "utf-8"));
    }
    
    config.customUrl = customUrl;
    
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
    
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
