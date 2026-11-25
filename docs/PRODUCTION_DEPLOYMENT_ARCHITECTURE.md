# AI Job Hunt Agent - Production Deployment & Multi-User Architecture Specification

This document provides the complete, production-ready architectural blueprint, cost models, infrastructure requirements, and multi-tenant browser-automation strategy for deploying the **AI Job Hunt Agent** to a live cloud environment.

> [!TIP]
> For an exhaustive, provider-by-provider pricing comparison (including Hetzner vs DigitalOcean vs AWS vs PaaS, LLM token unit economics, proxy rates, and Total Cost of Ownership tiers), see [`docs/PRICING_AND_INFRASTRUCTURE_COMPARISON.md`](file:///e:/Personal%20Projects/AI-Job-Hunt-Agent/docs/PRICING_AND_INFRASTRUCTURE_COMPARISON.md).

---

## 1. Executive Summary & Cost Estimation

### Monthly Cost Breakdown

| Component | Provider & Tier | Specifications | Monthly Cost | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Compute (VPS)** | **Hetzner Cloud** (CX22 / CPX21) *(Recommended)* | 2–3 vCPU, 4 GB RAM, 40 GB NVMe | **~$5 – $8 / mo** (€4.50 – €7.00) | Best performance-to-cost ratio for running Next.js + Python + Chrome. |
| | **Oracle Cloud Infrastructure (OCI)** | 4 OCPU, 24 GB RAM (Ampere A1 ARM) | **$0.00 / mo** | Always Free tier (subject to regional availability). |
| | **DigitalOcean / Linode** | 2 vCPU, 4 GB RAM | **$24.00 / mo** | Traditional cloud VPS. |
| | **Railway / Render (PaaS)** | Container (2 GB RAM, 24/7) | **$12 – $20 / mo** | Setup is easier, but memory management for Chrome can be restrictive. |
| **Database** | **MongoDB Atlas M0** | 512 MB Storage, Shared RAM | **$0.00 / mo** | Sufficient for tens of thousands of jobs, contacts, and outreach logs. |
| **AI / LLMs** | **Groq Cloud API** | Llama 3.3 70B & Llama 3.1 8B | **$0.00 – $1.00 / mo** | Generous free tier; pay-as-you-go is fractions of a cent per 1M tokens. |
| **SMTP / Email** | **Gmail SMTP / Resend** | Free Tier (up to 3,000 emails/mo) | **$0.00 / mo** | Suitable for typical personal or low-volume outreach. |
| **Domain & SSL** | Cloudflare + Namecheap | Custom Domain + Free SSL | **~$0.80 / mo** ($10/yr) | Managed DNS, SSL termination, and DDoS protection. |
| **Total Estimated Cost** | — | — | **$5.00 – $9.00 / mo** | **(or $0.00 on Oracle Free Tier)** |

> [!IMPORTANT]
> **Why Serverless (Vercel/Netlify) is Not Viable**:
> Next.js API routes in this codebase (e.g. `/api/jd-automation/route.ts`) spawn local Python processes (`jd_parser.py`, `doc_generator.py`) and control Chromium via CLI tools. Vercel serverless functions have a 50MB–250MB size limit, cannot launch local Python virtual environments, and cannot execute persistent browser processes. A **Linux Virtual Private Server (VPS)** or **Docker host** is required.

---

## 2. The Cloud Browser Automation Challenge (`browser-act`)

On a local Windows desktop, `browser-act` opens a visible Chrome window (`--headed`) so the user can complete OAuth, solve CAPTCHAs, or log into LinkedIn.

On a cloud server:
1. **No Display Hardware**: Servers operate headlessly without physical graphics cards or monitors (`$DISPLAY` is unset).
2. **Physical Separation**: Even if a browser opens on an Ubuntu server in a remote datacenter, the end-user sitting at home looking at their web browser cannot see or interact with it.

To support remote browser interactions, we evaluate three production strategies:

---

## 3. Remote Browser Solutions Comparison

```
┌─────────────────────────────────────────────────────────────────────────────────────────┐
│                                 Strategy Comparison                                     │
├─────────────────────────┬──────────────────────┬─────────────────┬──────────────────────┤
│ Metric                  │ Strategy 1: Cookie   │ Strategy 2:     │ Strategy 3: Managed  │
│                         │ Sync (Headless)      │ noVNC Streaming │ Cloud Browser APIs   │
├─────────────────────────┼──────────────────────┼─────────────────┼──────────────────────┤
│ Monthly Cost            │ $0                   │ $0 (on same VPS)│ Free tier or $20+/mo │
│ User Experience         │ Paste cookie once    │ Live Chrome in  │ Live Chrome in       │
│                         │                      │ Web Dashboard   │ Web Dashboard        │
│ Cloud Infrastructure    │ Xvfb only            │ Xvfb + noVNC +  │ External API         │
│ Complexity              │ (Very Low)           │ WebSocket proxy │ (Very Low)           │
│ Multi-User Isolation    │ Per-record DB state  │ Port & Display  │ Managed by Cloud     │
│                         │                      │ Pool            │ Provider             │
│ Anti-Bot Risk           │ Low                  │ Medium-High     │ Low (Built-in proxies)
└─────────────────────────┴──────────────────────┴─────────────────┴──────────────────────┘
```

---

## 4. In-Depth: Strategy 2 Architecture (Interactive noVNC Sandbox)

For scenarios where users **must** interactively complete sign-ups or OAuth inside the web dashboard, use **Xvfb (X Virtual Framebuffer)** and **noVNC**.

### Architecture Diagram

```
[ User A Browser ] ──── WebSocket (WSS) ────┐
                                             ▼
[ Nginx Reverse Proxy ] ──────────► [ Port 6101 ] ──► [ Xvfb :101 ] ──► [ Chrome: User A Profile ]
  (Auth / SSL Termination)                   │
                                             ▼
[ User B Browser ] ──── WebSocket (WSS) ────┐
                                             ▼
[ Nginx Reverse Proxy ] ──────────► [ Port 6102 ] ──► [ Xvfb :102 ] ──► [ Chrome: User B Profile ]
```

### Multi-Tenant Isolation Rules

To prevent User B from viewing User A’s active session or accessing their private credentials:

1. **Dynamic Virtual Display Allocation**:
   - Each session is assigned an ephemeral display ID: `DISPLAY=:${100 + sessionIndex}` (e.g., `:101`, `:102`).
2. **Dedicated User Data Directory (`--user-data-dir`)**:
   - Profiles are segregated on disk:
     ```text
     /var/data/browser_profiles/{userId}/
     ```
   - User cookies, local storage, and cached logins never mix with other users.
3. **Ephemeral WebSocket Streaming Port**:
   - `x11vnc` captures the specific display and streams over `websockify` on a dedicated port (e.g., `6101`, `6102`).
   - A single-use cryptographically signed JWT token protects the stream URL so unauthorized users cannot intercept the video feed.

### Session Lifecycle & Persistence Workflow

```
1. User clicks "Launch Session" in Dashboard
   │
   ├──► Backend checks active session limits (Max 2-3 concurrent on 4GB VPS)
   ├──► Allocates Display (:101) & Port (6101)
   ├──► Spawns: Xvfb :101 -screen 0 1280x800x24
   ├──► Spawns: x11vnc -display :101 -rfbport 5901 -localhost
   ├──► Spawns: websockify 6101 localhost:5901
   └──► Spawns: browser-act --user-data-dir=/var/data/browser_profiles/{userId}
   │
2. Dashboard renders <iframe src="https://agent.yourdomain.com/vnc/vnc.html?token=..."/>
   │
3. User interacts with Chrome directly inside the browser tab
   │
4. Termination & State Preservation:
   ├── User clicks "Disconnect" OR Idle Watchdog reaches 10 minutes:
   ├── Gracefully terminates Chrome, x11vnc, websockify, and Xvfb
   └── Cookies and session files remain safely saved in /var/data/browser_profiles/{userId}
```

### Capacity Planning (4 GB RAM VPS)

- **Headless Chrome**: ~250 MB – 400 MB RAM per instance.
- **Interactive Headed Chrome + Xvfb + noVNC**: ~600 MB – 900 MB RAM per active stream.
- **Next.js + Node Server**: ~300 MB RAM.
- **System OS & Services**: ~500 MB RAM.

> [!CAUTION]
> On a 4 GB RAM server, **hard-cap concurrent interactive browser sessions to a maximum of 2 to 3**. Implement an active session counter in MongoDB or in-memory mutex to queue requests if the server is at capacity.

---

## 5. Step-by-Step Server Setup Guide (Ubuntu 24.04 LTS)

### Phase 1: Base Packages & Dependencies
```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Node.js 20 LTS & PM2
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2

# Install Python 3.12, venv, and build tools
sudo apt install -y python3-pip python3-venv build-essential

# Install Chrome and Headless Display utilities
sudo apt install -y wget curl unzip xvfb x11vnc novnc websockify
wget https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb
sudo apt install -y ./google-chrome-stable_current_amd64.deb
rm google-chrome-stable_current_amd64.deb
```

### Phase 2: Project Deployment & Python Virtual Environment
```bash
# Clone repository
git clone <YOUR_REPO_URL> /var/www/ai-job-hunt
cd /var/www/ai-job-hunt

# Setup Python Virtual Environment
python3 -m venv venv
source venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt

# Install browser-act CLI globally or inside virtualenv
pip install browser-act-cli || npm install -g browser-act

# Build Next.js Dashboard
cd /var/www/ai-job-hunt/dashboard
npm install
npm run build
```

### Phase 3: Process Management via PM2 (`ecosystem.config.js`)
Create an ecosystem configuration file in the project root:

```javascript
module.exports = {
  apps: [
    {
      name: "job-hunt-dashboard",
      cwd: "/var/www/ai-job-hunt/dashboard",
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3000",
      env: {
        NODE_ENV: "production",
        PORT: 3000
      }
    }
  ]
};
```

Start the application:
```bash
pm2 start ecosystem.config.js
pm2 save
pm2 startup
```

### Phase 4: Nginx Reverse Proxy with WebSocket Streaming Support
Configure `/etc/nginx/sites-available/job-hunt`:

```nginx
server {
    server_name agent.yourdomain.com;

    # Next.js Application
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }

    # noVNC Interactive WebSockets
    location /vnc-stream/ {
        proxy_pass http://127.0.0.1:6100/; # Dynamic upstream or base port
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "Upgrade";
        proxy_set_header Host $host;
        proxy_read_timeout 600s;
        proxy_send_timeout 600s;
    }

    listen 80;
}
```
Secure with SSL:
```bash
sudo certbot --nginx -d agent.yourdomain.com
```

---

## 6. Anti-Bot & Operational Safety Safeguards

When running scraping agents from a data center IP address:
1. **Datacenter IP Detection**: LinkedIn and Cloudflare routinely detect and challenge IPs belonging to AWS, DigitalOcean, and Hetzner.
   - *Mitigation*: For production scaling, route browser requests through a rotating residential proxy pool (e.g., Bright Data, Smartproxy, or IPRoyal) configured via `browser-act --proxy`.
2. **Randomized Human Delays**:
   - Maintain staggered delays (3–8 seconds) between DOM navigations to prevent rapid pattern blocking.
3. **Session Re-use**:
   - Never initiate fresh logins per job parse. Always load existing session profiles from disk to minimize login verification triggers.

---

## 7. Recommended Rollout Strategy

1. **Stage 1 (Launch Minimum Viable Deployment)**:
   - Deploy on **Hetzner Cloud (€4.50/mo)** or **Oracle Free Tier**.
   - Use **Strategy 1 (Cookie Sync)**: Export your LinkedIn session cookie and store it in `.env` or the settings dashboard. Run scrapers with `xvfb-run` headlessly.
   - Use **Groq API** for AI inference.
   - *Result*: Zero maintenance, lowest possible cost ($0 to $5/month), completely stable.

2. **Stage 2 (Multi-User Interactive Sandbox)**:
   - If public users must perform authenticated portal registrations, enable **Strategy 2 (noVNC streaming)** with the dynamic port/display manager and idle auto-termination watchdog.
