import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const configFilePath = path.join(process.cwd(), '..', 'email_config.json');

function validateTemplate(subject: string, body: string): { valid: boolean; error?: string } {
  const checkBraces = (text: string) => {
    let open = 0;
    for (const char of text) {
      if (char === '{') open++;
      if (char === '}') open--;
      if (open < 0 || open > 1) return false;
    }
    return open === 0;
  };

  if (!checkBraces(subject) || !checkBraces(body)) {
    return { valid: false, error: "Mismatched or nested curly braces in template variables (e.g. '{variable}')" };
  }

  const getPlaceholders = (text: string) => {
    const matches = text.match(/\{[^}]+\}/g) || [];
    return matches.map(m => m.slice(1, -1).trim());
  };

  const allowedPlaceholders = ['firstName', 'company', 'title', 'jobRoleSentence'];
  const subjectPlaceholders = getPlaceholders(subject);
  const bodyPlaceholders = getPlaceholders(body);
  const allPlaceholders = [...subjectPlaceholders, ...bodyPlaceholders];

  for (const p of allPlaceholders) {
    if (!allowedPlaceholders.includes(p)) {
      return { 
        valid: false, 
        error: `Invalid template variable '{${p}}'. Supported variables are: ${allowedPlaceholders.map(v => `{${v}}`).join(', ')}` 
      };
    }
  }

  if (!bodyPlaceholders.includes('company')) {
    return { valid: false, error: "Template body must contain the '{company}' variable placeholder to customize the outreach company name." };
  }
  if (!bodyPlaceholders.includes('firstName')) {
    return { valid: false, error: "Template body must contain the '{firstName}' variable placeholder to address the recruiter." };
  }

  return { valid: true };
}

export async function GET(request: Request) {
  try {
    const authUser = await (await import('@/app/lib/auth')).getAuthUser(request);
    if (authUser) {
      const db = await (await import('@/app/lib/db')).getDb();
      if (db) {
        const user = await db.collection('users').findOne({ _id: new (await import('mongodb')).ObjectId(authUser.userId) });
        if (user && user.emailConfig) {
          return NextResponse.json(user.emailConfig);
        }
      }
    }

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
    const authUser = await (await import('@/app/lib/auth')).getAuthUser(request);
    
    // Validate email template if present
    if (config.template) {
      const validation = validateTemplate(config.template.subject || "", config.template.body || "");
      if (!validation.valid) {
        return NextResponse.json({ error: validation.error }, { status: 400 });
      }
    }

    if (authUser) {
      const db = await (await import('@/app/lib/db')).getDb();
      if (db) {
        await db.collection('users').updateOne(
          { _id: new (await import('mongodb')).ObjectId(authUser.userId) },
          { $set: { emailConfig: config, updatedAt: new Date() } }
        );
      }
    }

    // Sync to email_config.json for CLI compatibility
    try {
      fs.writeFileSync(configFilePath, JSON.stringify(config, null, 2), 'utf8');
    } catch (e) {}

    return NextResponse.json({ success: true, message: "Email configuration saved successfully!" });
  } catch (error) {
    console.error("Error writing email config:", error);
    return NextResponse.json({ error: "Failed to write config" }, { status: 500 });
  }
}
