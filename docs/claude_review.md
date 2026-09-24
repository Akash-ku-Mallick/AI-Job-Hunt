Secrets (`service_account.json`, `email_config.json`, resume) are correctly gitignored. Spawning 3 parallel reviewers with strict output budgets.

I've started three reviewers on Sonnet, each capped at about 400 words of output to keep token use low:
1. **Docs vs code:** checks what the `docs/` folder describes against what's actually built.
2. **Python backend:** reviews architecture, bugs and security, and compile-checks every file.
3. **Dashboard and landing:** checks against your RTK Query standards doc, looks for API route security problems, and runs the typecheck and lint.

What I've found so far:
- **Secrets look safe:** `service_account.json`, `email_config.json` and `my_resume.pdf` are all gitignored and not tracked.
- **Build output is committed:** `landing/client/dist/` and `landing/server/dist/` are in git. Scraped HTML samples (`indeed_test.html`, `*_posts_sample_response.html`) and `Gurugram.csv` are also tracked, which makes the repo bigger than it needs to be.
- **`tests/` and `mcp_server/` have no source code:** they only contain `__pycache__`, so there are no tests in the repo.

I'll combine everything into one ranked report when the agents finish.

Backend review is in. Still waiting on the other two reviewers (docs vs code, and dashboard/landing).

The dashboard and landing review is done. Still waiting on the docs-vs-code reviewer.

# AI Job Hunt Agent: review

The pipeline design is sound and much of what the docs describe is built. Two problems stand out before anything else: the dashboard's API routes have no login check, and some automation carries real risk to your accounts and legal exposure. All Python files compile, and TypeScript typechecks with no errors, but there is no test suite and lint fails badly.

## Critical: fix first
1. **No login check on API routes that start processes.** These routes can start or kill Python processes and wipe `outputs/`, and none of them check for a session: `dashboard/src/app/api/pipeline/start`, `scraper/start`, `profile/extract`, `portals/browser-act` and `portals/auto-signup`. There's no `middleware.ts` either. Anyone who can reach the Next.js server can run them. **Fix:** add a `middleware.ts` that reuses the JWT check from `api/auth/me` and covers every `/api/**` route except `/api/auth/*`.
2. **SMTP probing of other companies' mail servers** in [email_verifier.py:51-106](email_verifier.py:51). It checks addresses directly against their servers, uses a fake sender, and has no per-domain rate limit. Your IP will likely get blacklisted. **Fix:** add a per-domain limit and make it opt-in, or switch to a verification API.
3. **Automated account creation on job portals, with bot-detection evasion.** This is in [portal_signup_bot.py:382](portal_signup_bot.py:382) and around lines 577-950, plus the Cloudflare-bypass scraping in [jd_parser.py:108-174](jd_parser.py:108). It breaks those sites' terms of service and puts your accounts at risk of bans. **Fix:** require you to confirm each form before it's submitted.

## High / medium
4. **SMTP password stored in plain text** in `email_config.json`, read by `main.py:361`, `scraper_pipeline.py:79` and `email_watcher.py:43`. It's gitignored, which is good, but it isn't encrypted. Moving it to the OS keyring would fix that.
5. **Dashboard lint: 615 problems (464 errors).** Almost all are uses of `any` in `dashboard/src/lib/store/api/*` and `types/configs.ts`, which goes against your own `RTK_QUERY_API_STANDARDS.md` §3.
6. **Build output is committed:** `landing/client/dist` and `landing/server/dist`. Scraped HTML samples and `Gurugram.csv` are tracked too. **Fix:** `git rm -r --cached` them and add them to `.gitignore`.
7. **`execSync` builds a shell command from a string** at `dashboard/.../scraper/start/route.ts:63`. Switch to `execFile` with an argument list.
8. **Errors silently swallowed** with `except Exception: pass` in many places: `main.py:291,401,421`, `mongo_client.py` and `email_verifier.py`. They should at least be logged.

## Code quality
- **Duplicated code.** The browser-act path/subprocess helper appears three times (`main.py:14`, `authenticated_scraper.py:17`, `jd_parser.py:69`), and the company-profile fallback twice (`groq_client.py:546`, `jd_parser.py:667`). The four portal configurators share one form shape across 300–650 lines each and could be a single generic `PortalConfigurator`.
- **Your personal details are hardcoded as defaults** (name, phone, email) in `groq_client.py`, `jd_parser.py` and `authenticated_scraper.py`. They should come only from `profile_config.json`.
- **No tests.** `tests/` and `mcp_server/` contain only leftover `__pycache__` files, no source code.

## Docs vs. what's built
| Doc | Status |
|---|---|
| SMTP verification | ✅ Matches the code closely |
| RTK Query standards | ✅ Structure is followed (base API, optimistic updates, live-streamed updates); ❌ the types rule is broken by the `any` usage |
| Landing page (codegen, i18n in en/hi/or) | ✅ |
| Application concept / modified architecture | ✅ All the core parts exist |
| Admin panel MFE / multi-tenant | ❌ None of it is built: no Turborepo/pnpm workspace, no role-based access, no admin routes |
| Production deployment | ❌ No PM2 config, Nginx config or noVNC setup in the repo |
| Multi-tenant claims | ⚠️ Contradicted by the code: `mongo_client.py:40` `get_primary_user_id()` assumes one user |

The docs mix today's single-user app with a planned SaaS version and don't say which is which. Marking the SaaS docs as "Planned" would fix that.

**Token use:** about 350k tokens across the three Sonnet reviewers, plus very little in the main session because each agent returned only a short summary. I can't measure that against your 60% target, since there's no baseline to compare to.

I'd suggest fixing #1 (the login middleware) and #6 (removing `dist/` from git) now; both are small, safe changes. Should I go ahead?