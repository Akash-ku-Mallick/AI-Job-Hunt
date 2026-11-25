import { requireAuth } from '@/app/lib/auth';
import { getDb } from '@/app/lib/db';
import { ObjectId } from 'mongodb';
import { maskSecrets, mergeSecrets } from '@/app/lib/secrets';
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

/** Reads the stored (unmasked) email config for this user, falling back to email_config.json. */
async function loadStoredConfig(userId: string): Promise<any | null> {
  const db = await getDb();
  if (db) {
    const user = await db.collection('users').findOne({ _id: new ObjectId(userId) }, { projection: { emailConfig: 1 } });
    if (user && user.emailConfig) return user.emailConfig;
  }
  if (fs.existsSync(configFilePath)) {
    try {
      return JSON.parse(fs.readFileSync(configFilePath, 'utf8'));
    } catch {}
  }
  return null;
}

export async function GET(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const stored = await loadStoredConfig(authCheck.user!.userId);
    // Never send stored secrets to the browser: password, oauth2.clientSecret/accessToken/refreshToken,
    // telegram.botToken, etc. are replaced by a mask plus a has<Field> boolean.
    return NextResponse.json(
      maskSecrets(
        stored || {
          provider: "Gmail",
          host: "smtp.gmail.com",
          port: "587",
          email: "",
          password: ""
        }
      )
    );
  } catch (error) {
    console.error("Error reading email config:", error);
    return NextResponse.json({ error: "Failed to read config" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const authCheck = await requireAuth(request);
  if (authCheck.errorResponse) return authCheck.errorResponse;

  try {
    const incoming = await request.json();
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
      return NextResponse.json({ error: "Invalid configuration payload" }, { status: 400 });
    }
    const authUser = authCheck.user!;

    // Validate email template if present
    if (incoming.template) {
      const validation = validateTemplate(incoming.template.subject || "", incoming.template.body || "");
      if (!validation.valid) {
        return NextResponse.json({ error: validation.error }, { status: 400 });
      }
    }

    // Secrets sent back as the mask (or blank) mean "keep the stored value".
    const stored = await loadStoredConfig(authUser.userId);
    const config = mergeSecrets(incoming, stored || {});

    const db = await getDb();
    if (db) {
      await db.collection('users').updateOne(
        { _id: new ObjectId(authUser.userId) },
        { $set: { emailConfig: config, updatedAt: new Date() } }
      );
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
