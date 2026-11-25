# Comprehensive Pricing Details & Infrastructure Comparison

This document provides a granular cost breakdown, provider-by-provider price comparison, and Total Cost of Ownership (TCO) models for deploying the **AI Job Hunt Agent** across different usage tiers (from solo job seeker to multi-tenant production SaaS).

---

## 1. Hosting & Compute Provider Comparison

The application requires running **Next.js 16**, **Python 3.12**, and **Chromium/headless browser** concurrently. A minimum of **2 vCPUs and 4 GB RAM** is recommended to avoid Out-Of-Memory (OOM) crashes during browser automation.

| Provider | Plan / Tier | vCPU | RAM | Storage | Bandwidth | Monthly Cost | Pros & Cons for This Stack |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Hetzner Cloud** *(Top Pick)* | **CX22** / **CPX21** | 2–3 vCPU | 4 GB | 40 GB NVMe | 20 TB | **€4.50 – €7.00 / mo**<br>*(~$5 – $8 USD)* | **Pros:** Unbeatable price-to-performance, fast NVMe, generous bandwidth.<br>**Cons:** Datacenters in EU & US East/West only. |
| **Oracle Cloud (OCI)** *(Best Free)* | **Ampere A1 (ARM)** | Up to 4 OCPU | Up to 24 GB | 50–200 GB | 10 TB | **$0.00 / mo**<br>*(Always Free)* | **Pros:** Exceptional free specs (24GB RAM).<br>**Cons:** ARM architecture requires ARM Chromium packages; region availability can be constrained. |
| **DigitalOcean** | **Basic Droplet** | 2 vCPU | 4 GB | 80 GB SSD | 4 TB | **$24.00 / mo** | **Pros:** Very stable, 1-click tools, great global network.<br>**Cons:** 3x–4x more expensive than Hetzner for identical RAM. |
| **Linode (Akamai)** | **Shared Linode 4GB** | 2 vCPU | 4 GB | 80 GB SSD | 4 TB | **$24.00 / mo** | **Pros:** Predictable billing, reliable worldwide nodes.<br>**Cons:** Higher cost for hobby/early stage projects. |
| **Vultr** | **Cloud Compute** | 2 vCPU | 4 GB | 80 GB NVMe | 3 TB | **$20.00 – $24.00 / mo** | **Pros:** High frequency CPU options, 32+ global regions.<br>**Cons:** Pricing comparable to DigitalOcean. |
| **AWS EC2** | **t4g.medium** (ARM) / **t3.medium** (x86) | 2 vCPU | 4 GB | 30 GB EBS | Pay-per-GB | **~$25.00 – $34.00 / mo** *(+ bandwidth)* | **Pros:** Enterprise ecosystem, spot instances available.<br>**Cons:** Complex billing, egress bandwidth charges add up quickly. |
| **Railway (PaaS)** | **Pro Plan (Usage)** | Dynamic | 4 GB cap | Shared | Included | **~$15.00 – $25.00 / mo** | **Pros:** Zero Linux server maintenance, auto-deploy from Git.<br>**Cons:** Ephemeral containers make persistent Chrome profiles harder; pricing scales with uptime. |
| **Render (PaaS)** | **Standard** | 1 vCPU | 2 GB | Shared | 100 GB | **$25.00 / mo** | **Pros:** Managed dashboard.<br>**Cons:** Only 2GB RAM on $25 plan (tight for Chromium); $85/mo for 4GB RAM. |

---

## 2. Database Options Comparison

| Option | Tier | Storage & RAM | Monthly Cost | Pros & Cons | Recommendation |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **MongoDB Atlas (M0 Free)** | Shared M0 | 512 MB Storage, Shared RAM | **$0.00 / mo** | **Pros:** Official cloud, auto-backups, zero maintenance, free forever.<br>**Cons:** Max 500 connections, pauses on long inactivity (rare). | **Recommended for Tier 1 & 2** (Stores ~50,000+ job records easily). |
| **Self-Hosted MongoDB (Docker on VPS)** | Embedded Container | Uses host disk & ~400 MB host RAM | **$0.00 extra** | **Pros:** No external network latency, complete data sovereignty.<br>**Cons:** Takes 400MB RAM away from Chrome; you manage backups. | Good if using Oracle Cloud 24GB free instance. |
| **MongoDB Atlas (Flex / M10)** | Dedicated Cluster | 10 GB – 80 GB SSD, Dedicated RAM | **$9.00 – $57.00 / mo** | **Pros:** Point-in-time recovery, dedicated performance.<br>**Cons:** Overkill for personal or early-stage use. | Only needed for multi-tenant commercial SaaS with 10k+ active users. |

---

## 3. AI / LLM Inference Cost Comparison

The agent performs JD analysis, CV matching, interview question generation, and email drafting. Below is a cost comparison assuming **500 input tokens + 300 output tokens (~800 total tokens) per analyzed job**.

| LLM Provider & Model | Cost per 1M Input Tokens | Cost per 1M Output Tokens | Cost per 100 Analyzed JDs | Cost for 1,000 Analyzed JDs/mo | Best Use Case |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Groq Cloud API** *(Llama 3.3 70B)* | **$0.59** | **$0.79** | **$0.05** | **~$0.53 / mo** *(or $0 on Free Tier)* | **Primary Recommendation**: Extremely fast (250+ tokens/sec) and near-free. |
| **Groq Cloud API** *(Llama 3.1 8B)* | **$0.05** | **$0.08** | **$0.005** | **~$0.05 / mo** *(or $0 on Free Tier)* | Ultra-budget parsing and fast JSON extraction. |
| **Google Gemini 2.5 Flash** | **$0.075** | **$0.30** | **$0.013** | **~$0.13 / mo** *(or $0 within free rate limits)* | High context window (1M tokens) for massive JDs or CV bundles. |
| **OpenAI GPT-4o-mini** | **$0.15** | **$0.60** | **$0.026** | **~$0.26 / mo** | Reliable fallback; robust JSON schema adherence. |
| **Anthropic Claude 3.5 Haiku** | **$0.80** | **$4.00** | **$0.16** | **~$1.60 / mo** | Excellent writing nuance for personalized outreach letters. |
| **Self-Hosted Ollama (Cloud GPU VPS)** | Flat server rental | Flat server rental | Fixed | **$40.00 – $90.00 / mo** *(RunPod / AWS g4dn)* | **Not Recommended**: Expensive for job hunt workloads when API inference is pennies. |

---

## 4. Browser Automation & Anti-Bot Infrastructure Comparison

To handle remote browser sessions (`browser-act`), authentication, and scraping anti-bot defenses:

### A. Browser Execution Environment

| Infrastructure Approach | Monthly Cost | Multi-User Support | Implementation Complexity | Best Fit |
| :--- | :---: | :---: | :---: | :--- |
| **Self-Hosted Xvfb + noVNC** *(On same VPS)* | **$0.00** | Dynamic display port pool (`:101`, `:102`) | Medium (Configure Xvfb, websockify, Nginx) | **Best for Budget**: Uses your existing VPS memory with zero extra monthly bills. |
| **Steel.dev** *(Cloud Browser API)* | **Free** (50 sessions) / **$30.00 / mo** | Handled natively by cloud API (live iframe embed) | Very Low (HTTP API call gives iframe URL) | **Best for Turnkey**: Zero server display config; built-in stealth fingerprinting. |
| **Browserless.io** | **Free** (1,000 req/mo) / **$50.00 / mo** | Managed browser instances | Very Low | Ideal for high-concurrency headless scraping grids. |
| **Browserbase** | **Free** (1 hr) / **$20.00 / mo** | Cloud sandboxes with replay & live view | Low | Great debugging sessions and built-in anti-captcha. |

### B. Anti-Bot Proxy Pool (LinkedIn & Indeed IP Protection)

Datacenter IPs (Hetzner, AWS, DigitalOcean) are sometimes challenged by LinkedIn with CAPTCHAs. Residential proxies solve this:

| Proxy Provider | Pricing Model | Starting Cost | Typical Job Hunter Volume (500MB–2GB/mo) |
| :--- | :--- | :--- | :--- |
| **Direct VPS IP** (No proxy) | Included with VPS | **$0.00** | $0 (Works if rate-limited with reasonable delays; may trigger occasional auth checks). |
| **Webshare.io** | Shared Datacenter / Rotating | **$2.99 / mo** (10 proxies) | ~$3.00 / mo |
| **Smartproxy** | Pay-as-you-go Residential | **$7.00 / GB** | ~$7.00 – $14.00 / mo (for ~1–2 GB scraping data) |
| **Bright Data** | Pay-as-you-go Residential | **$8.40 / GB** | ~$8.00 – $16.00 / mo |
| **IPRoyal** | Non-expiring Residential | **$4.00 / GB** (no expiration) | **~$4.00 / mo** (very cost-effective for scraping text) |

---

## 5. Email & SMTP Delivery Services

| Service | Free Tier Allowance | Paid Tiers | Pros & Cons |
| :--- | :--- | :--- | :--- |
| **Personal Gmail SMTP** | **500 emails / day** (Free) | $0.00 | Uses existing Gmail App Password. Perfect for solo users, but not suited for multi-user commercial apps. |
| **Google Workspace SMTP** | **2,000 emails / day** | $6.00 / user / mo | High deliverability with custom business domain (`you@yourdomain.com`). |
| **Resend** | **3,000 emails / mo** (100/day) | $20.00 / mo (50,000 emails) | Modern developer API, instant DNS verification, stellar deliverability. |
| **Amazon SES** | **62,000 emails / mo** (from EC2) or $0.10 / 1k emails | $0.10 per 1,000 emails | Cheapest high-volume email provider in the world (~$0.50/mo for 5,000 emails). |
| **SendGrid** | **100 emails / day** (Free) | $19.95 / mo (50,000 emails) | Strict verification; free tier has a 100/day hard limit. |

---

## 6. Total Cost of Ownership (TCO) Tiers

### Tier 1: "Solo Hunter" (1 User — Personal Deployment)
*Workload: ~30–50 JDs analyzed per day, automated email outreach, personal LinkedIn session.*

```
├── Compute: Hetzner CX22 (4 GB RAM, 2 vCPU)  ─────────── €4.50 (~$5.00)
├── Database: MongoDB Atlas M0 (512 MB) ───────────────── $0.00
├── AI Inference: Groq API (Llama 3.3 70B) ────────────── $0.00 (Free Tier)
├── Browser Automation: Self-hosted Xvfb + noVNC ──────── $0.00
├── Proxy: Direct VPS with polite delays ──────────────── $0.00
├── Email: Personal Gmail SMTP with App Password ──────── $0.00
└── Domain: Custom .com on Cloudflare ─────────────────── ~$0.80 ($10/year)
────────────────────────────────────────────────────────────────────────
TOTAL MONTHLY COST:                                       ~$5.80 / month
(or $0.80 / month on Oracle Cloud Free Tier)
```

---

### Tier 2: "Pro Hunter / Small Group" (2–5 Concurrent Users)
*Workload: ~200 JDs analyzed per day, 2–3 concurrent interactive browser sessions, custom domain email.*

```
├── Compute: Hetzner CPX21 (3 vCPU, 4 GB RAM, 80GB NVMe) ─ €7.00 (~$7.80)
├── Database: MongoDB Atlas M0 ────────────────────────── $0.00
├── AI Inference: Groq API / Gemini 2.5 Flash ─────────── ~$1.50
├── Browser Automation: Self-hosted noVNC Multi-Tenant ─── $0.00
├── Proxies: IPRoyal Pay-As-You-Go (2 GB pool) ────────── $8.00
├── Email: Resend Free Tier (up to 3,000 emails/mo) ───── $0.00
└── Domain + DNS: Cloudflare ──────────────────────────── ~$0.80
────────────────────────────────────────────────────────────────────────
TOTAL MONTHLY COST:                                       ~$18.10 / month
```

---

### Tier 3: "SaaS Scale" (20–50+ Active Users)
*Workload: Continuous background scraping, dedicated cloud browser grid, high deliverability transactional email.*

```
├── Compute: Dedicated 8 vCPU, 16 GB RAM VPS (Hetzner CCX33) ── €38.00 (~$42.00)
├── Database: MongoDB Atlas Dedicated M10 ────────────────────── $57.00
├── AI Inference: Groq Pay-as-you-go + GPT-4o-mini Fallback ──── ~$15.00
├── Browser Grid: Steel.dev Pro / Managed Cloud Browsers ──────── $30.00
├── Proxies: Residential Proxy Pool (10 GB/mo) ────────────────── $40.00
├── Email: Amazon SES / Resend Pro ────────────────────────────── $20.00
└── Domain, Monitoring (Sentry / Datadog free tiers) ──────────── ~$1.00
────────────────────────────────────────────────────────────────────────
TOTAL MONTHLY COST:                                              ~$205.00 / month
```

---

## 7. Cost Optimization Checklist (How to Keep Bills Near Zero)

1. **Leverage Groq's Free Rate Limits**: Avoid spinning up expensive cloud GPUs for Ollama. Groq offers thousands of free tokens every single minute, which covers virtually all personal job application workflows.
2. **Use MongoDB Atlas M0**: 512 MB can hold over 50,000 full JSON job documents. Do not upgrade to a paid database cluster until your database size exceeds 450 MB.
3. **Run noVNC on the Existing VPS**: Avoid third-party cloud browser subscriptions ($30–$50/mo) initially. Running `Xvfb` and `websockify` on your Hetzner VPS costs **$0 extra**.
4. **Implement Idle Watchdogs**: Ensure the server kills idle Chrome sessions after 10 minutes so memory is freed for the next operation.
5. **Use Free Oracle Cloud if Available**: If Oracle's Ampere A1 (24 GB RAM) is available in your preferred region, your monthly server cost will literally be **$0.00**.
