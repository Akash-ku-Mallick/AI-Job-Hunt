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

export async function GET() {
  try {
    if (!fs.existsSync(configFilePath)) {
      const defaultConfig = {
        minScore: 80,
        llmModel: "llama3.2",
        searches: [
          {
            role: "Frontend Engineer",
            location: "Remote",
            salaryMin: "100000",
            salaryCurrency: "USD",
            salaryPeriod: "Yearly",
            workMode: ["2"],
            customInstructions: "",
            llmModel: "llama3.2",
          },
        ],
        role: "Frontend Engineer",
        location: "Remote",
        salaryMin: "100000",
        salaryCurrency: "USD",
        salaryPeriod: "Yearly",
        workMode: "Remote",
        customInstructions: "",
      };
      return NextResponse.json(defaultConfig);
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
    return NextResponse.json({ success: true, config: updatedConfig });
  } catch (error) {
    console.error("Error writing linkedin config:", error);
    return NextResponse.json({ error: "Failed to write config" }, { status: 500 });
  }
}
