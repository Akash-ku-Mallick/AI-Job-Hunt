# Pre-Public Repository Hygiene & Attribution Checklist

Before switching `https://github.com/Akash-ku-Mallick/AI-Job-Hunt` from **Private** to **Public**, complete the audit items below so personal information, debug captures, and historical commits are sanitized.

---

## 1. Personal Data & Tracked Sample Files (Sanitized in Working Tree)

All items below have been sanitized in source files or untracked (`git rm --cached`) and added to `.gitignore` (`profile_config.example.json` added as template). **Still verify before flipping visibility** in case you also want generic defaults for board configs (`*_config.json`):

- [x] Untracked & gitignored `profile_config.json`, `indeed_posts_sample_response.html`, `linkedin_posts_sample_response.html`, `indeed_test.html`, `screenshot.png`, `Gurugram.csv`, and `frontend_referrals.json`.
- [x] Replaced hardcoded personal email/phone/LinkedIn/resume filename fallbacks in:
  - `dashboard/scripts/run-migration.js`
  - `dashboard/scripts/seed-database.js`
  - `dashboard/src/app/lib/migrate.ts`
  - `dashboard/src/app/(dashboard)/hr-pipeline/page.tsx`
  - `dashboard/src/app/(dashboard)/integrations/page.tsx`
  - `dashboard/src/app/api/portals/browser-act/route.ts`
  - `dashboard/src/components/ui/TemplateConfigurator.tsx`
  - `dashboard/src/lib/agencies/constants.ts`
  - `main.py` & `portal_signup_bot.py`
  - `tests/test_outreach_writer.py` (reads optional local `profile_config.json` tokens dynamically instead of storing a phone literal in Git)
- [ ] Optional: Review per-board config JSONs (`linkedin_config.json`, `indeed_config.json`, `hirist_config.json`, `naukri_config.json`, `wellfound_config.json`, `greenhouse_config.json`) if you prefer `.example.json` defaults instead of your search rules.
- [x] Already ignored by `.gitignore`: `.env`, `firebase_service_account*.json`, `reports/`, `.tunnel_state.json`, `.report_server.lock`, `.tunnel.lock`, `email_config.json`, `frontend_jobs.json`, `my_resume.pdf`.

---

## 2. Clean Git History Before Flipping Visibility to Public

Deleting sensitive files in a new commit does **not** remove them from older commits once the repository becomes public. After fixing Section 1 above:

1. Remove sensitive paths and rewrite string literals across all branches/tags using [`git-filter-repo`](https://github.com/newren/git-filter-repo) (on a fresh mirror backup first).
2. Inspect `git log --all` and re-run a grep audit across `git rev-list --all`.
3. Force-push cleaned refs (`main`, `develop`, tags) while the repo is still **Private**.

---

## 3. GitHub Repository Ownership & Protection Settings

Once history is clean and before/immediately upon going **Public**:

- [ ] **LICENSE & NOTICE**: Keep `LICENSE` and `NOTICE` in the root of default branch (`main` / `develop`) so GitHub displays license terms prominently.
- [ ] **Branch Protection**: Require pull requests and prevent direct force-pushes on `main` and `develop`.
- [ ] **Secret Scanning & Push Protection**: Enable in GitHub *Settings → Code security and analysis*.
- [ ] **Visibility Check**: Merge clean `develop` into `main` (or set the default branch cleanly) so public visitors land directly on documented, licensed code.
