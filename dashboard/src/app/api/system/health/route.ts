import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { getDb, getLastMongoError } from '@/app/lib/db';
import { cloudinary } from '@/app/lib/cloudinary';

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

export async function GET() {
  const checks: HealthCheckItem[] = [];
  const rootDir = path.join(process.cwd(), '..');

  // 1. MongoDB Atlas Connection Check
  try {
    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) {
      checks.push({
        id: 'mongodb',
        name: 'MongoDB Atlas Connection',
        category: 'DATABASE',
        status: 'FAIL',
        required: true,
        message: 'MONGODB_URI environment variable is missing in .env',
        fixGuide: 'Set MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/job_hunt_db in your .env file.'
      });
    } else {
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

        checks.push({
          id: 'mongodb',
          name: 'MongoDB Atlas Connection',
          category: 'DATABASE',
          status: 'FAIL',
          required: true,
          message: errorExplanation,
          details: lastErr ? `${lastErr.name}: ${lastErr.message}` : undefined,
          fixGuide: fixSuggestion
        });
      } else {
        await db.command({ ping: 1 });
        const userCount = await db.collection('users').countDocuments();
        const jobCount = await db.collection('jobs').countDocuments();
        const portalCount = await db.collection('portals').countDocuments();

        checks.push({
          id: 'mongodb',
          name: 'MongoDB Atlas Connection',
          category: 'DATABASE',
          status: 'PASS',
          required: true,
          message: 'Connected successfully to MongoDB Atlas.',
          details: `Database: ${db.databaseName} | Users: ${userCount} | Jobs: ${jobCount} | Portals: ${portalCount}`
        });
      }
    }
  } catch (err: any) {
    checks.push({
      id: 'mongodb',
      name: 'MongoDB Atlas Connection',
      category: 'DATABASE',
      status: 'FAIL',
      required: true,
      message: `Database connection error: ${err.message}`,
      fixGuide: 'Verify Atlas credentials and whitelist your IP (0.0.0.0/0).'
    });
  }

  // 2. Python Virtual Environment & Dependencies Check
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
      checks.push({
        id: 'python_venv',
        name: 'Python Virtual Environment',
        category: 'PYTHON',
        status: 'FAIL',
        required: true,
        message: 'Python virtual environment folder "venv" not found in project root.',
        fixGuide: 'Run "python -m venv venv" in the project root, then run "venv\\Scripts\\pip install -r requirements.txt".'
      });
    } else {
      // Test running python and importing core libraries
      try {
        const importCheck = execSync(
          `"${pythonExe}" -c "import pypdf, pymongo, reportlab; print('PACKAGES_OK')"`,
          { timeout: 4000, encoding: 'utf8' }
        );

        if (importCheck.includes('PACKAGES_OK')) {
          checks.push({
            id: 'python_venv',
            name: 'Python Environment & Dependencies',
            category: 'PYTHON',
            status: 'PASS',
            required: true,
            message: 'Python venv active and core dependencies (pypdf, pymongo, reportlab) verified.',
            details: `Binary: ${pythonExe}`
          });
        } else {
          checks.push({
            id: 'python_venv',
            name: 'Python Dependencies',
            category: 'PYTHON',
            status: 'WARN',
            required: true,
            message: 'Python executable found, but some dependencies may be missing.',
            fixGuide: 'Run ".\\venv\\Scripts\\pip install -r requirements.txt" to install required packages.'
          });
        }
      } catch (pyErr: any) {
        checks.push({
          id: 'python_venv',
          name: 'Python Dependencies',
          category: 'PYTHON',
          status: 'WARN',
          required: true,
          message: 'Python executable exists, but dependency check timed out or failed.',
          details: pyErr.message,
          fixGuide: 'Run ".\\venv\\Scripts\\pip install -r requirements.txt" in your terminal.'
        });
      }
    }
  } catch (err: any) {
    checks.push({
      id: 'python_venv',
      name: 'Python Environment',
      category: 'PYTHON',
      status: 'FAIL',
      required: true,
      message: `Error checking Python environment: ${err.message}`
    });
  }

  // 3. Cloudinary Asset Storage Check
  try {
    const cName = (process.env.CLOUDINARY_CLOUD_NAME || '').replace(/['"]/g, '').trim();
    const cKey = (process.env.CLOUDINARY_API_KEY || '').replace(/['"]/g, '').trim();
    const cSec = (process.env.CLOUDINARY_API_SECRET || '').replace(/['"]/g, '').trim();

    if (!cName || !cKey || !cSec) {
      checks.push({
        id: 'cloudinary',
        name: 'Cloudinary Resume Storage',
        category: 'STORAGE',
        status: 'FAIL',
        required: true,
        message: 'Cloudinary credentials (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) missing in .env.',
        fixGuide: 'Copy your Cloudinary Cloud Name, API Key, and API Secret from your Cloudinary console into .env.'
      });
    } else {
      try {
        const pingRes = await cloudinary.api.ping();
        checks.push({
          id: 'cloudinary',
          name: 'Cloudinary Resume Storage',
          category: 'STORAGE',
          status: 'PASS',
          required: true,
          message: 'Cloudinary API authenticated successfully.',
          details: `Cloud: ${cName} | Status: ${pingRes?.status || 'OK'}`
        });
      } catch (cErr: any) {
        checks.push({
          id: 'cloudinary',
          name: 'Cloudinary Resume Storage',
          category: 'STORAGE',
          status: 'FAIL',
          required: true,
          message: `Cloudinary authentication failed: ${cErr?.message || 'Invalid credentials'}`,
          fixGuide: 'Verify your CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET in .env.'
        });
      }
    }
  } catch (err: any) {
    checks.push({
      id: 'cloudinary',
      name: 'Cloudinary Resume Storage',
      category: 'STORAGE',
      status: 'FAIL',
      required: true,
      message: `Error verifying Cloudinary: ${err.message}`
    });
  }

  // 4. Groq AI & LLM Engine Check
  try {
    const groqKey = (process.env.GROQ_API_KEY || '').trim();
    const configuredOllama = (process.env.OLLAMA_HOST || '').trim();
    const candidateOllamaHost = configuredOllama || 'http://localhost:11434';

    // 1. Probe Ollama on candidate host
    let isOllamaRunning = false;
    let ollamaModels: string[] = [];
    let ollamaError: string | null = null;

    try {
      let host = candidateOllamaHost;
      if (!host.startsWith('http://') && !host.startsWith('https://')) {
        host = `http://${host}`;
      }
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2500);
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

    // 2. Evaluate AI status based on Groq vs Ollama
    if (isOllamaRunning) {
      const targetModel = process.env.OLLAMA_MODEL || 'llama3.2';
      const hasTarget = ollamaModels.some(m => m.includes(targetModel) || m.includes('llama3.2') || m.includes('llama'));

      checks.push({
        id: 'ai_engine',
        name: 'Local Ollama AI Engine',
        category: 'AI',
        status: 'PASS',
        required: false,
        message: `Ollama is LIVE and verified locally with ${ollamaModels.length} models: ${ollamaModels.join(', ')}`,
        details: `Host: ${candidateOllamaHost} | Selected Model: ${targetModel}${hasTarget ? ' (Installed)' : ' (Download suggested)'}`
      });
    } else if (groqKey && groqKey !== 'your_groq_api_key_here') {
      checks.push({
        id: 'ai_engine',
        name: 'Groq Cloud AI Engine',
        category: 'AI',
        status: 'PASS',
        required: false,
        message: 'GROQ_API_KEY configured for high-speed Llama 3.3 70B & 3.1 8B evaluation.',
        details: `Key: ***${groqKey.slice(-4)}`
      });
    } else {
      checks.push({
        id: 'ai_engine',
        name: 'AI / LLM Inference Engine',
        category: 'AI',
        status: 'WARN',
        required: false,
        message: configuredOllama
          ? `OLLAMA_HOST is set to ${configuredOllama}, but Ollama is not responding (${ollamaError || 'Connection refused'}).`
          : 'Neither local Ollama (http://localhost:11434) nor GROQ_API_KEY was detected.',
        fixGuide: 'To use local AI: Launch the Ollama app on your PC (https://ollama.com) and run "ollama run llama3.2".\nOr for cloud AI: Get a free key from https://console.groq.com and set GROQ_API_KEY=gsk_... in your .env.'
      });
    }
  } catch (err: any) {
    checks.push({
      id: 'ai_engine',
      name: 'AI Engine',
      category: 'AI',
      status: 'WARN',
      required: false,
      message: `Error checking AI config: ${err.message}`
    });
  }

  // 5. Email & SMTP Transporter Check
  try {
    const emailConfigPath = path.join(rootDir, 'email_config.json');
    let emailConfig: any = null;
    if (fs.existsSync(emailConfigPath)) {
      emailConfig = JSON.parse(fs.readFileSync(emailConfigPath, 'utf8'));
    }

    if (emailConfig && emailConfig.email && emailConfig.password) {
      checks.push({
        id: 'email_smtp',
        name: 'SMTP Email Outreach',
        category: 'EMAIL',
        status: 'PASS',
        required: false,
        message: `Configured for ${emailConfig.email} (${emailConfig.provider || 'SMTP'}).`,
        details: `Host: ${emailConfig.host}:${emailConfig.port}`
      });
    } else {
      checks.push({
        id: 'email_smtp',
        name: 'SMTP Email Outreach',
        category: 'EMAIL',
        status: 'WARN',
        required: false,
        message: 'Email SMTP credentials not fully configured in email_config.json.',
        fixGuide: 'Go to Candidate Profile Hub (/profile) to configure your Gmail address and 16-character Google App Password.'
      });
    }
  } catch (err: any) {
    checks.push({
      id: 'email_smtp',
      name: 'SMTP Email Outreach',
      category: 'EMAIL',
      status: 'WARN',
      required: false,
      message: `Error checking email config: ${err.message}`
    });
  }

  // 6. Browser-Act Automation CLI Check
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
        execSync('browser-act --version', { stdio: 'ignore' });
        browserActFound = true;
      } catch (e) {}
    }

    if (browserActFound) {
      checks.push({
        id: 'browser_act',
        name: 'Browser-Act CLI Automation',
        category: 'BROWSER',
        status: 'PASS',
        required: false,
        message: 'browser-act executable detected for stealth scraping & portal automation.',
        details: `Path: ${browserActPath}`
      });
    } else {
      checks.push({
        id: 'browser_act',
        name: 'Browser-Act CLI Automation',
        category: 'BROWSER',
        status: 'WARN',
        required: false,
        message: 'browser-act CLI not detected in standard paths.',
        fixGuide: 'Run "npm install -g browser-act" or "uv tool install browser-act-cli" to enable stealth browser scraping.'
      });
    }
  } catch (err: any) {
    checks.push({
      id: 'browser_act',
      name: 'Browser-Act CLI',
      category: 'BROWSER',
      status: 'WARN',
      required: false,
      message: `Could not verify browser-act: ${err.message}`
    });
  }

  // 7. Master Resume File Check
  try {
    const resumePath = path.join(rootDir, 'my_resume.pdf');
    const hasLocalResume = fs.existsSync(resumePath);

    if (hasLocalResume) {
      const stats = fs.statSync(resumePath);
      checks.push({
        id: 'resume_pdf',
        name: 'Master Resume Document',
        category: 'RESUME',
        status: 'PASS',
        required: true,
        message: 'my_resume.pdf found in workspace root.',
        details: `File size: ${Math.round(stats.size / 1024)} KB`
      });
    } else {
      checks.push({
        id: 'resume_pdf',
        name: 'Master Resume Document',
        category: 'RESUME',
        status: 'WARN',
        required: true,
        message: 'my_resume.pdf not found in root directory.',
        fixGuide: 'Place your master resume as "my_resume.pdf" in the project root or upload it via the Candidate Profile Hub (/profile).'
      });
    }
  } catch (err: any) {
    checks.push({
      id: 'resume_pdf',
      name: 'Master Resume',
      category: 'RESUME',
      status: 'WARN',
      required: true,
      message: `Error checking resume: ${err.message}`
    });
  }

  // 8. Auth JWT Secrets Check
  const jwtSecret = process.env.JWT_SECRET;
  const jwtRefreshSecret = process.env.JWT_REFRESH_SECRET;
  if (jwtSecret && jwtRefreshSecret) {
    checks.push({
      id: 'auth_jwt',
      name: 'Authentication JWT Secrets',
      category: 'AUTH',
      status: 'PASS',
      required: true,
      message: 'JWT_SECRET and JWT_REFRESH_SECRET configured in .env.'
    });
  } else {
    checks.push({
      id: 'auth_jwt',
      name: 'Authentication JWT Secrets',
      category: 'AUTH',
      status: 'FAIL',
      required: true,
      message: 'JWT_SECRET or JWT_REFRESH_SECRET missing in .env.',
      fixGuide: 'Add JWT_SECRET=your_secret_key and JWT_REFRESH_SECRET=your_refresh_secret in your .env file.'
    });
  }

  const hasFailures = checks.some((c) => c.status === 'FAIL');
  const hasWarnings = checks.some((c) => c.status === 'WARN');
  const passedCount = checks.filter((c) => c.status === 'PASS').length;

  return NextResponse.json({
    timestamp: new Date().toISOString(),
    overallStatus: hasFailures ? 'FAIL' : hasWarnings ? 'WARN' : 'PASS',
    passedCount,
    totalCount: checks.length,
    checks
  });
}
