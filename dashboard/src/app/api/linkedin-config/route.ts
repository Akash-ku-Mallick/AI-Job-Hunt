import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const configFilePath = path.join(process.cwd(), '..', 'linkedin_config.json');

const normalizeWorkModeArray = (val: any): string[] => {
  if (!val) return ["2"];
  if (Array.isArray(val)) {
    return val.map((v) => {
      const s = String(v).trim().toLowerCase();
      if (s === "on-site" || s === "onsite" || s === "1") return "1";
      if (s === "remote" || s === "2") return "2";
      if (s === "hybrid" || s === "3") return "3";
      return String(v);
    });
  }
  const s = String(val).trim().toLowerCase();
  if (s === "on-site" || s === "onsite" || s === "1") return ["1"];
  if (s === "remote" || s === "2") return ["2"];
  if (s === "hybrid" || s === "3") return ["3"];
  if (s.includes(",")) {
    return s.split(",").map((p) => p.trim()).filter(Boolean);
  }
  return ["2"];
};

import { getDb } from '@/app/lib/db';
import { getAuthUser } from '@/app/lib/auth';
import { ObjectId } from 'mongodb';
import { DEFAULT_SEARCH_CONFIG } from '@/types/configs';

export async function GET(request: Request) {
  try {
    const db = await getDb();
    if (db) {
      const authUser = await getAuthUser(request);
      let query: any = { isDefault: true };
      if (authUser?.userId) {
        try { query = { userId: new ObjectId(authUser.userId) }; } catch {}
      } else {
        const primary = await db.collection('users').findOne({}, { projection: { _id: 1 } });
        if (primary?._id) query = { userId: primary._id };
      }

      const doc = await db.collection('user_search_configs').findOne(query);
      if (doc?.providers?.linkedin) {
        return NextResponse.json(doc.providers.linkedin);
      }
    }

    if (!fs.existsSync(configFilePath)) {
      return NextResponse.json(DEFAULT_SEARCH_CONFIG.providers.linkedin);
    }

    const data = fs.readFileSync(configFilePath, 'utf8');
    const config = JSON.parse(data);

    // Normalize searches array
    if (!Array.isArray(config.searches) || config.searches.length === 0) {
      config.searches = [
        {
          role: config.role || "Full Stack Developer",
          location: config.location || "Remote",
          salaryMin: config.salaryMin || "100000",
          salaryCurrency: config.salaryCurrency || "USD",
          salaryPeriod: config.salaryPeriod || "Yearly",
          workMode: normalizeWorkModeArray(config.workMode),
          customInstructions: config.customInstructions || "",
          llmModel: config.llmModel || "llama3.2",
        },
      ];
    } else {
      config.searches = config.searches.map((s: any) => ({
        role: s.role || "",
        location: s.location || "",
        salaryMin: s.salaryMin || "",
        salaryCurrency: s.salaryCurrency || "USD",
        salaryPeriod: s.salaryPeriod || "Yearly",
        workMode: normalizeWorkModeArray(s.workMode),
        customInstructions: s.customInstructions || "",
        llmModel: s.llmModel || config.llmModel || "llama3.2",
      }));
    }

    config.minScore = typeof config.minScore === "number" ? config.minScore : 80;
    config.llmModel = config.llmModel || "llama3.2";

    return NextResponse.json(config);
  } catch (error) {
    console.error("Error reading linkedin config:", error);
    return NextResponse.json({ error: "Failed to read config" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();

    // Preserve existing extra fields like customUrl, resumeLink, etc.
    let existingConfig: any = {};
    if (fs.existsSync(configFilePath)) {
      try {
        existingConfig = JSON.parse(fs.readFileSync(configFilePath, 'utf8'));
      } catch (e) {}
    }

    const searches = Array.isArray(body.searches) && body.searches.length > 0
      ? body.searches.map((s: any) => ({
          role: s.role || "",
          location: s.location || "",
          salaryMin: s.salaryMin || "",
          salaryCurrency: s.salaryCurrency || "USD",
          salaryPeriod: s.salaryPeriod || "Yearly",
          workMode: normalizeWorkModeArray(s.workMode),
          customInstructions: s.customInstructions || "",
          llmModel: s.llmModel || body.llmModel || "llama3.2",
        }))
      : [
          {
            role: body.role || existingConfig.role || "Full Stack Developer",
            location: body.location || existingConfig.location || "Remote",
            salaryMin: body.salaryMin || existingConfig.salaryMin || "100000",
            salaryCurrency: body.salaryCurrency || existingConfig.salaryCurrency || "USD",
            salaryPeriod: body.salaryPeriod || existingConfig.salaryPeriod || "Yearly",
            workMode: normalizeWorkModeArray(body.workMode || existingConfig.workMode),
            customInstructions: body.customInstructions || existingConfig.customInstructions || "",
            llmModel: body.llmModel || existingConfig.llmModel || "llama3.2",
          },
        ];

    const primaryTarget = searches[0];

    const updatedConfig = {
      ...existingConfig,
      ...body,
      minScore: typeof body.minScore === "number" ? body.minScore : (existingConfig.minScore || 80),
      llmModel: body.llmModel || existingConfig.llmModel || "llama3.2",
      searches,
      // Mirror primary target to root for legacy scripts
      role: primaryTarget.role,
      location: primaryTarget.location,
      salaryMin: primaryTarget.salaryMin,
      salaryCurrency: primaryTarget.salaryCurrency,
      salaryPeriod: primaryTarget.salaryPeriod,
      workMode: primaryTarget.workMode.join(","),
      customInstructions: primaryTarget.customInstructions,
    };

    fs.writeFileSync(configFilePath, JSON.stringify(updatedConfig, null, 2), 'utf8');

    const db = await getDb();
    if (db) {
      const authUser = await getAuthUser(request);
      let query: any = { isDefault: true };
      if (authUser?.userId) {
        try { query = { userId: new ObjectId(authUser.userId) }; } catch {}
      } else {
        const primary = await db.collection('users').findOne({}, { projection: { _id: 1 } });
        if (primary?._id) query = { userId: primary._id };
      }
      await db.collection('user_search_configs').updateOne(
        query,
        { $set: { 'providers.linkedin': updatedConfig, updatedAt: new Date() } },
        { upsert: true }
      );
    }

    return NextResponse.json({ success: true, config: updatedConfig });
  } catch (error) {
    console.error("Error writing linkedin config:", error);
    return NextResponse.json({ error: "Failed to write config" }, { status: 500 });
  }
}
