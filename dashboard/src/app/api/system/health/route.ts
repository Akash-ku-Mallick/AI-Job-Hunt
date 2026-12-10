import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';
import { getDb, getLastMongoError } from '@/app/lib/db';
import { cloudinary } from '@/app/lib/cloudinary';

const execAsync = promisify(exec);

export interface HealthCheckItem {
  id: string;
  name: string;
  category: 'DATABASE' | 'PYTHON' | 'STORAGE' | 'AI' | 'EMAIL' | 'BROWSER' | 'RESUME' | 'AUTH';
  status: 'PASS' | 'WARN' | 'FAIL';
  required: boolean;
  message: string;
  details?: string;
  fixGuide?: string;
}

// In-memory cache to keep health check instant on frequent polling
let cachedHealthResult: { data: any; timestamp: number } | null = null;
const HEALTH_CACHE_TTL = 60000; // 60 seconds

/** Bounds a slow/hanging check (e.g. an external ping) so one flaky probe can't
 *  stall the whole Promise.all and blow up the route's overall latency. */
function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then((v) => {
      clearTimeout(timer);
      resolve(v);
    }).catch(() => {
      clearTimeout(timer);
      resolve(fallback);
    });
  });
}

async function checkMongo(): Promise<HealthCheckItem> {
  try {
    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) {
      return {
        id: 'mongodb',
        name: 'MongoDB Atlas Connection',
        category: 'DATABASE',
        status: 'FAIL',
        required: true,
        message: 'MONGODB_URI environment variable is missing in .env',
        fixGuide: 'Set MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/job_hunt_db in your .env file.'
      };
    }

    const db = await getDb();
    if (!db) {
      const lastErr = getLastMongoError();
      const errStr = (lastErr?.message || '').toLowerCase();

      let errorExplanation = 'Could not connect to MongoDB Atlas database.';
      let fixSuggestion = 'Check if your password contains special characters (URL encode @ as %40) and verify that IP 0.0.0.0/0 is allowed in MongoDB Atlas Network Access.';

      if (errStr.includes('querysrv') || errStr.includes('enotfound') || errStr.includes('etimeout')) {
        errorExplanation = `DNS SRV lookup failed for Atlas: ${lastErr?.message}`;
        fixSuggestion = 'Your local Wi-Fi router / ISP DNS is dropping or timing out on DNS SRV queries. Fix: Change your PC network DNS to 8.8.8.8 (Google) or 1.1.1.1 (Cloudflare), or disconnect from a restrictive VPN/hotspot.';
      } else if (errStr.includes('timed out') || errStr.includes('serverselection') || errStr.includes('connection timed out')) {
        errorExplanation = `Connection timed out after 15s: ${lastErr?.message}`;
        fixSuggestion = 'Atlas server did not respond in time. Verify that 0.0.0.0/0 is added in MongoDB Atlas -> Network Access, and outbound port 27017 is not blocked by your firewall.';
      } else if (errStr.includes('auth') || errStr.includes('bad auth') || errStr.includes('credential')) {
        errorExplanation = `Authentication failed: ${lastErr?.message}`;
        fixSuggestion = 'Atlas rejected the username/password. Verify the password in .env and ensure special characters are URL-encoded.';
      } else if (lastErr) {
        errorExplanation = `Database connection failed: ${lastErr.message}`;
      }

      return {
        id: 'mongodb',
        name: 'MongoDB Atlas Connection',
        category: 'DATABASE',
        status: 'FAIL',
        required: true,
        message: errorExplanation,
        details: lastErr ? `${lastErr.name}: ${lastErr.message}` : undefined,
        fixGuide: fixSuggestion
      };
    }

    // Ping and fetch fast O(1) metadata counts in parallel
    const [, userCount, jobCount, portalCount] = await Promise.all([
      db.command({ ping: 1 }),
      db.collection('users').estimatedDocumentCount().catch(() => 0),
      db.collection('jobs').estimatedDocumentCount().catch(() => 0),
      db.collection('portals').estimatedDocumentCount().catch(() => 0)
    ]);

    return {
      id: 'mongodb',
      name: 'MongoDB Atlas Connection',
      category: 'DATABASE',
      status: 'PASS',
      required: true,
      message: 'Connected successfully to MongoDB Atlas.',
      details: `Database: ${db.databaseName} | Users: ~${userCount} | Jobs: ~${jobCount} | Portals: ~${portalCount}`
    };
  } catch (err: any) {
    return {
      id: 'mongodb',
      name: 'MongoDB Atlas Connection',
      category: 'DATABASE',
      status: 'FAIL',
      required: true,
      message: `Database connection error: ${err.message}`,
      fixGuide: 'Verify Atlas credentials and whitelist your IP (0.0.0.0/0).'
    };
  }
}

async function checkPython(rootDir: string): Promise<HealthCheckItem> {
  try {
    const venvWin = path.join(rootDir, 'venv', 'Scripts', 'python.exe');
    const venvPosix = path.join(rootDir, 'venv', 'bin', 'python');
    let pythonExe = '';

    if (fs.existsSync(venvWin)) {
      pythonExe = venvWin;
    } else if (fs.existsSync(venvPosix)) {
      pythonExe = venvPosix;
    }

    if (!pythonExe) {
      return {
        id: 'python_venv',
        name: 'Python Virtual Environment',
        category: 'PYTHON',
        status: 'FAIL',
        required: true,
        message: 'Python virtual environment folder "venv" not found in project root.',
        fixGuide: 'Run "python -m venv venv" in the project root, then run "venv\\Scripts\\pip install -r requirements.txt".'
      };
    }

    // Fast async check without blocking Node event loop
    try {
      const { stdout } = await execAsync(
        `"${pythonExe}" -c "import pypdf, pymongo, reportlab; print('PACKAGES_OK')"`,
        { timeout: 3500, encoding: 'utf8' }
      );

      if (stdout.includes('PACKAGES_OK')) {
        return {
          id: 'python_venv',
          name: 'Python Environment & Dependencies',
          category: 'PYTHON',
          status: 'PASS',
          required: true,
          message: 'Python venv active and core dependencies (pypdf, pymongo, reportlab) verified.',
          details: `Binary: ${pythonExe}`
        };
      } else {
        return {
          id: 'python_venv',
          name: 'Python Dependencies',
          category: 'PYTHON',
          status: 'WARN',
          required: true,
          message: 'Python executable found, but some dependencies may be missing.',
          fixGuide: 'Run ".\\venv\\Scripts\\pip install -r requirements.txt" to install required packages.'
        };
      }
    } catch (pyErr: any) {
      return {
        id: 'python_venv',
        name: 'Python Dependencies',
        category: 'PYTHON',
        status: 'WARN',
        required: true,
        message: 'Python executable exists, but dependency check timed out or failed.',
        details: pyErr.message,
        fixGuide: 'Run ".\\venv\\Scripts\\pip install -r requirements.txt" in your terminal.'
      };
    }
  } catch (err: any) {
    return {
      id: 'python_venv',
      name: 'Python Environment',
      category: 'PYTHON',
      status: 'FAIL',
      required: true,
      message: `Error checking Python environment: ${err.message}`
    };
  }
}

async function checkCloudinary(): Promise<HealthCheckItem> {
  try {
    const cName = (process.env.CLOUDINARY_CLOUD_NAME || '').replace(/['"]/g, '').trim();
    const cKey = (process.env.CLOUDINARY_API_KEY || '').replace(/['"]/g, '').trim();
    const cSec = (process.env.CLOUDINARY_API_SECRET || '').replace(/['"]/g, '').trim();

    if (!cName || !cKey || !cSec) {
      return {
        id: 'cloudinary',
        name: 'Cloudinary Resume Storage',
        category: 'STORAGE',
        status: 'FAIL',
        required: true,
        message: 'Cloudinary credentials missing in .env.',
        fixGuide: 'Copy your Cloudinary Cloud Name, API Key, and API Secret from your Cloudinary console into .env.'
      };
    }

    const pingRes = await cloudinary.api.ping();
    return {
      id: 'cloudinary',
      name: 'Cloudinary Resume Storage',
      category: 'STORAGE',
      status: 'PASS',
      required: true,
      message: 'Cloudinary API authenticated successfully.',
      details: `Cloud: ${cName} | Status: ${pingRes?.status || 'OK'}`
    };
  } catch (cErr: any) {
    return {
      id: 'cloudinary',
      name: 'Cloudinary Resume Storage',
      category: 'STORAGE',
      status: 'FAIL',
      required: true,
      message: `Cloudinary error: ${cErr?.message || 'Invalid credentials'}`
    };
  }
}

async function checkAi(): Promise<HealthCheckItem> {
  try {
    const groqKey = (process.env.GROQ_API_KEY || '').trim();
    const openRouterKey = (process.env.OPENROUTER_API_KEY || '').trim();
    const hasGroq = Boolean(groqKey && groqKey !== 'your_groq_api_key_here');
    const hasOpenRouter = Boolean(openRouterKey && openRouterKey !== 'your_openrouter_api_key_here');
    const configuredOllama = (process.env.OLLAMA_HOST || '').trim();
    const candidateOllamaHost = configuredOllama || 'http://localhost:11434';

    let isOllamaRunning = false;
    let ollamaModels: string[] = [];
    let ollamaError: string | null = null;

    try {
      let host = candidateOllamaHost;
      if (!host.startsWith('http://') && !host.startsWith('https://')) {
        host = `http://${host}`;
      }
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);
      const ollamaRes = await fetch(`${host.replace(/\/+$/, '')}/api/tags`, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (ollamaRes.ok) {
        const tagsData = await ollamaRes.json();
        isOllamaRunning = true;
        ollamaModels = (tagsData.models || []).map((m: any) => m.name);
      } else {
        ollamaError = `HTTP ${ollamaRes.status}`;
      }
    } catch (e: any) {
      ollamaError = e.message;
    }

    if (isOllamaRunning) {
      const targetModel = process.env.OLLAMA_MODEL || 'llama3.2';
      const hasTarget = ollamaModels.some(m => m.includes(targetModel) || m.includes('llama3.2') || m.includes('llama'));
      const cloudBackends = [hasGroq && 'Groq', hasOpenRouter && 'OpenRouter'].filter(Boolean).join(' + ');

      return {
        id: 'ai_engine',
        name: cloudBackends ? `Local Ollama + ${cloudBackends}` : 'Local Ollama AI Engine',
        category: 'AI',
        status: 'PASS',
        required: false,
        message: `Ollama is LIVE with ${ollamaModels.length} models: ${ollamaModels.join(', ')}${cloudBackends ? ` (Cloud ready: ${cloudBackends})` : ''}`,
        details: `Host: ${candidateOllamaHost} | Selected Model: ${targetModel}${hasTarget ? ' (Installed)' : ' (Download suggested)'}`
      };
    } else if (hasGroq || hasOpenRouter) {
      const activeEngines = [
        hasGroq && `Groq (***${groqKey.slice(-4)})`,
        hasOpenRouter && `OpenRouter (${process.env.OPENROUTER_MODEL || 'openai/gpt-4o-mini'}, ***${openRouterKey.slice(-4)})`,
      ].filter(Boolean);

      return {
        id: 'ai_engine',
        name: hasGroq && hasOpenRouter ? 'Groq + OpenRouter AI Engine' : hasOpenRouter ? 'OpenRouter Cloud AI Engine' : 'Groq Cloud AI Engine',
        category: 'AI',
        status: 'PASS',
        required: false,
        message: `Cloud LLM inference configured: ${activeEngines.join(' · ')}`,
        details: activeEngines.join(' | ')
      };
    } else {
      return {
        id: 'ai_engine',
        name: 'AI / LLM Inference Engine',
        category: 'AI',
        status: 'WARN',
        required: false,
        message: configuredOllama
          ? `OLLAMA_HOST is set to ${configuredOllama}, but Ollama is not responding (${ollamaError || 'Connection refused'}).`
          : 'No local Ollama, GROQ_API_KEY, or OPENROUTER_API_KEY was detected.',
        fixGuide: 'Launch Ollama (https://ollama.com) or configure GROQ_API_KEY / OPENROUTER_API_KEY in .env for cloud inference.'
      };
    }
  } catch (err: any) {
    return {
      id: 'ai_engine',
      name: 'AI Engine',
      category: 'AI',
      status: 'WARN',
      required: false,
      message: `Error checking AI config: ${err.message}`
    };
  }
}

async function checkEmail(rootDir: string): Promise<HealthCheckItem> {
  try {
    const emailConfigPath = path.join(rootDir, 'email_config.json');
    let emailConfig: any = null;
    if (fs.existsSync(emailConfigPath)) {
      emailConfig = JSON.parse(fs.readFileSync(emailConfigPath, 'utf8'));
    }

    if (emailConfig && emailConfig.email && emailConfig.password) {
      return {
        id: 'email_smtp',
        name: 'SMTP Email Outreach',
        category: 'EMAIL',
        status: 'PASS',
        required: false,
        message: `Configured for ${emailConfig.email} (${emailConfig.provider || 'SMTP'}).`,
        details: `Host: ${emailConfig.host}:${emailConfig.port}`
      };
    } else {
      return {
        id: 'email_smtp',
        name: 'SMTP Email Outreach',
        category: 'EMAIL',
        status: 'WARN',
        required: false,
        message: 'Email SMTP credentials not fully configured in email_config.json.',
        fixGuide: 'Go to Candidate Profile Hub (/profile) to configure your Gmail address and 16-character Google App Password.'
      };
    }
  } catch (err: any) {
    return {
      id: 'email_smtp',
      name: 'SMTP Email Outreach',
      category: 'EMAIL',
      status: 'WARN',
      required: false,
      message: `Error checking email config: ${err.message}`
    };
  }
}

async function checkBrowserAct(rootDir: string): Promise<HealthCheckItem> {
  try {
    let browserActFound = false;
    let browserActPath = 'browser-act';

    const home = process.env.USERPROFILE || process.env.HOME || '';
    const candidates = [
      path.join(rootDir, 'venv', 'Scripts', 'browser-act.exe'),
      path.join(rootDir, 'venv', 'bin', 'browser-act'),
      path.join(home, '.local', 'bin', 'browser-act.exe'),
      path.join(home, '.local', 'bin', 'browser-act'),
      path.join(home, 'AppData', 'Roaming', 'npm', 'browser-act.cmd')
    ];

    for (const c of candidates) {
      if (fs.existsSync(c)) {
        browserActFound = true;
        browserActPath = c;
        break;
      }
    }

    if (!browserActFound) {
      try {
        await execAsync('browser-act --version', { timeout: 2000 });
        browserActFound = true;
      } catch (e) {}
    }

    if (browserActFound) {
      return {
        id: 'browser_act',
        name: 'Browser-Act CLI Automation',
        category: 'BROWSER',
        status: 'PASS',
        required: false,
        message: 'browser-act executable detected for stealth scraping & portal automation.',
        details: `Path: ${browserActPath}`
      };
    } else {
      return {
        id: 'browser_act',
        name: 'Browser-Act CLI Automation',
        category: 'BROWSER',
        status: 'WARN',
        required: false,
        message: 'browser-act CLI not detected in standard paths.',
        fixGuide: 'Run "npm install -g browser-act" or "uv tool install browser-act-cli" to enable stealth browser scraping.'
      };
    }
  } catch (err: any) {
    return {
      id: 'browser_act',
      name: 'Browser-Act CLI',
      category: 'BROWSER',
      status: 'WARN',
      required: false,
      message: `Could not verify browser-act: ${err.message}`
    };
  }
}

async function checkResume(rootDir: string): Promise<HealthCheckItem> {
  try {
    const resumePath = path.join(rootDir, 'my_resume.pdf');
    const hasLocalResume = fs.existsSync(resumePath);

    if (hasLocalResume) {
      const stats = fs.statSync(resumePath);
      return {
        id: 'resume_pdf',
        name: 'Master Resume Document',
        category: 'RESUME',
        status: 'PASS',
        required: true,
        message: 'my_resume.pdf found in workspace root.',
        details: `File size: ${Math.round(stats.size / 1024)} KB`
      };
    } else {
      return {
        id: 'resume_pdf',
        name: 'Master Resume Document',
        category: 'RESUME',
        status: 'WARN',
        required: true,
        message: 'my_resume.pdf not found in root directory.',
        fixGuide: 'Place your master resume as "my_resume.pdf" in the project root or upload it via Candidate Profile Hub (/profile).'
      };
    }
  } catch (err: any) {
    return {
      id: 'resume_pdf',
      name: 'Master Resume',
      category: 'RESUME',
      status: 'WARN',
      required: true,
      message: `Error checking resume: ${err.message}`
    };
  }
}

async function checkAuth(): Promise<HealthCheckItem> {
  const jwtSecret = process.env.JWT_SECRET;
  const jwtRefreshSecret = process.env.JWT_REFRESH_SECRET;
  if (jwtSecret && jwtRefreshSecret) {
    return {
      id: 'auth_jwt',
      name: 'Authentication JWT Secrets',
      category: 'AUTH',
      status: 'PASS',
      required: true,
      message: 'JWT_SECRET and JWT_REFRESH_SECRET configured in .env.'
    };
  } else {
    return {
      id: 'auth_jwt',
      name: 'Authentication JWT Secrets',
      category: 'AUTH',
      status: 'FAIL',
      required: true,
      message: 'JWT_SECRET or JWT_REFRESH_SECRET missing in .env.',
      fixGuide: 'Add JWT_SECRET=your_secret_key and JWT_REFRESH_SECRET=your_refresh_secret in your .env file.'
    };
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  // Accept both `?refresh=1` (current) and the legacy `?fresh=true` alias.
  const bypassCache = searchParams.get('refresh') === '1' || searchParams.get('fresh') === 'true';
  const now = Date.now();

  // Return cached result if valid and not explicitly bypassed
  if (!bypassCache && cachedHealthResult && now - cachedHealthResult.timestamp < HEALTH_CACHE_TTL) {
    return NextResponse.json(cachedHealthResult.data, {
      headers: { 'X-Cache': 'HIT', 'Cache-Control': 'public, max-age=60' }
    });
  }

  const rootDir = path.join(process.cwd(), '..');

  // Run all 8 health checks concurrently in parallel with Promise.all. Each
  // network/child-process-bound check is individually time-boxed so one slow
  // probe (e.g. a stalled Mongo/Cloudinary connection) can't drag the whole
  // route's latency up - previously measured at 12+ seconds.
  const checks = await Promise.all([
    withTimeout(checkMongo(), 6000, {
      id: 'mongodb', name: 'MongoDB Atlas Connection', category: 'DATABASE',
      status: 'WARN', required: true, message: 'MongoDB check timed out after 6s.'
    } as HealthCheckItem),
    withTimeout(checkPython(rootDir), 5000, {
      id: 'python_venv', name: 'Python Environment', category: 'PYTHON',
      status: 'WARN', required: true, message: 'Python check timed out after 5s.'
    } as HealthCheckItem),
    withTimeout(checkCloudinary(), 5000, {
      id: 'cloudinary', name: 'Cloudinary Resume Storage', category: 'STORAGE',
      status: 'WARN', required: true, message: 'Cloudinary check timed out after 5s.'
    } as HealthCheckItem),
    withTimeout(checkAi(), 3000, {
      id: 'ai_engine', name: 'AI / LLM Inference Engine', category: 'AI',
      status: 'WARN', required: false, message: 'AI engine check timed out after 3s.'
    } as HealthCheckItem),
    checkEmail(rootDir),
    withTimeout(checkBrowserAct(rootDir), 3000, {
      id: 'browser_act', name: 'Browser-Act CLI Automation', category: 'BROWSER',
      status: 'WARN', required: false, message: 'browser-act check timed out after 3s.'
    } as HealthCheckItem),
    checkResume(rootDir),
    checkAuth()
  ]);

  const hasFailures = checks.some((c) => c.status === 'FAIL');
  const hasWarnings = checks.some((c) => c.status === 'WARN');
  const passedCount = checks.filter((c) => c.status === 'PASS').length;

  const responseData = {
    timestamp: new Date().toISOString(),
    overallStatus: hasFailures ? 'FAIL' : hasWarnings ? 'WARN' : 'PASS',
    passedCount,
    totalCount: checks.length,
    checks
  };

  cachedHealthResult = {
    data: responseData,
    timestamp: now
  };

  return NextResponse.json(responseData, {
    headers: { 'X-Cache': 'MISS', 'Cache-Control': 'public, max-age=60' }
  });
}
