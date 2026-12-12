---
name: team-deployer
description: One-shot team installer. Deploys or upgrades the full engineering team (project-architect + 11 specialists) for both Antigravity and Claude Code, and bootstraps project directives into a workspace. Runs a Project Calibration Interview to customize design guidelines. Use on "deploy the team", "setup the engineering team", or "initialize agent team".
---

# Master AI Engineering Team Deployer

This skill is the carrier for your entire AI engineering department. Its purpose is to deploy or upgrade the team's 12 agent skills in a project workspace, bootstrap and calibrate the foundational project directives, and hand execution over to the `project-architect`.

## 🗂️ The Team

| # | Skill | Persona | Domain |
|---|-------|---------|--------|
| 1 | `project-architect` | Marco | Lead Orchestrator & Tech Lead |
| 2 | `database-administrator` | Owen | Migrations, RPCs, indexing, imports |
| 3 | `security-infrastructure-advisor` | Nora | RLS, authorization, API routes, CVE scanning |
| 4 | `code-quality-analyst` | Ada | Code review, type safety, duplication, hygiene |
| 5 | `frontend-design-reviewer` | Stella | UI/UX, design guidelines, responsive, forms |
| 6 | `qa-testing-engineer` | Quinn | Verification, test data, regressions, edge cases |
| 7 | `devops-engineer` | Kai | Build, deployment, env vars, guards, scheduled jobs |
| 8 | `api-integration-specialist` | Rex | External APIs, LLM providers, webhooks |
| 9 | `performance-engineer` | Blaze | Web Vitals, hosting cost, rendering, caching |
| 10 | `living-docs-keeper` | Iris | Doc drift detection, runbooks, deferred register |
| 11 | `release-docs-manager` | Leo | Versioning, CHANGELOG, release notes |
| 12 | `growth-chronicler` | Sage | Project learning recorder, harvester & exporter |

> **Note:** `team-absorber` (Darwin) and `skill-creator` are also part of the team but live **exclusively in the team repo** (`~/ai-engineering-team/`). They are never deployed to client projects. Darwin is the evolution engine that absorbs Sage's exported learnings back into the team's skill files; new skills are authored in the team repo, not in a project.

## 📁 Where the Team Lives in a Project

Everything the team owns is under `.agents/` — nothing at the project root:

| Path | What |
|------|------|
| `.agents/skills/<name>/SKILL.md` | The specialists. Antigravity discovers these natively. |
| `.agents/rules/project_architect.md` | The always-on Architect rule (mirrored to `.agent/rules/` for older Antigravity versions). |
| `.agents/team/` | `version`, `checksums`, `sync-skills.sh`, `team-check.sh`, `backup/` |
| `.claude/skills/` | Generated copy for Claude Code — git-ignored, rebuilt by `.agents/team/sync-skills.sh`. |
| `CLAUDE.md` | A managed block that imports the always-on rule for Claude Code. |

Team files are read-only in a project. Project-specific rules go in `AGENTS.md`.

---

## 🚀 Step-by-Step Deployment Workflow

When the user requests team deployment (e.g., "deploy the team"), execute the following steps:

### Step 1: Unpack the Team
Run the team repo's deploy script — do not copy files by hand, it does more than copy:

```bash
~/ai-engineering-team/deploy-team.sh --dry-run /path/to/project   # preview, writes nothing
~/ai-engineering-team/deploy-team.sh /path/to/project
```

The script installs the skills, the always-on rule, the tooling and the Claude Code adapter; adds a `.gitignore` baseline; and stamps the project with `.agents/team/version` (team release and codename) and `.agents/team/checksums`.

**Upgrading an existing project:** the same command upgrades it.
- Any team file that was edited inside the project since the last deploy is reported as `EDITED IN THIS PROJECT` and its previous copy is saved under `.agents/team/backup/<timestamp>/` before being replaced. Those edits are learnings: hand them to the `growth-chronicler` (Sage) — "log skill drift" — so they reach the team repo instead of being lost.
- A project deployed before team 2.0 has `skill-*/` directories at its root; the script backs them up and removes them.
- Always run `--dry-run` first, and never upgrade a project with uncommitted work the user has not acknowledged — the upgrade should be its own commit.

### Step 2: Bootstrap Foundational Directives
The deploy script copies the baseline templates from `assets/directives/` to the project root. It only copies files that do NOT already exist — existing directives are never overwritten:
- `AGENTS.md` — 3-layer architecture, team protocol, mandatory-plumbing registry, project rules
- `DATABASE_SCHEMA.md` — Skeleton with RLS posture, for living-docs-keeper
- `DESIGN_GUIDELINES.md` — Smart defaults (customized in Step 3)
- `INFRASTRUCTURE.md` — Skeleton: git workflow, migrations, services and plan limits
- `LEARNINGS.md` — Empty learning log for the growth-chronicler

In a project that already has these, compare them with the current templates and offer to add the sections the project is missing.

### Step 3: Project Calibration Interview
Run this interview to customize the directives for the new project. **If the user says "I don't know", "not sure", or "recommend me something", use the SMART DEFAULTS listed below.**

```
🚀 AI Engineering Team — Project Calibration

I need a few details to customize the team for your project. 
If you're unsure about any answer, just say "recommend me something" and I'll use smart defaults.

── PROJECT BASICS ──
1. What's the project name?
2. What framework are you using?
   → Options: Next.js / Vite + React / SvelteKit / Astro / Other
   → DEFAULT: Next.js (App Router)
3. What CSS approach?
   → Options: Tailwind CSS / Vanilla CSS / styled-components / CSS Modules / Other
   → DEFAULT: Tailwind CSS v4
4. What backend/database?
   → Options: Supabase / Firebase / PlanetScale / Custom API / Other
   → DEFAULT: Supabase
5. What language is the product in, and which locale and timezone does it use?
   → DEFAULT: English, the owner's locale and timezone

── DESIGN IDENTITY ──
6. What visual style do you want?
   → Options: Modern Minimalist / Bold & Vibrant / Glassmorphism / Dark Mode / Corporate Clean / Other
   → DEFAULT: Modern Minimalist
7. Primary brand color? (hex or description)
   → DEFAULT: Slate 800 (#1E293B) — dark, professional
8. Accent color? (hex or description)
   → DEFAULT: Blue 500 (#3B82F6) — clean, modern
9. Background treatment?
   → Options: Light / Dark / Adaptive (system preference)
   → DEFAULT: Light (Slate 50 / #F8FAFC)
10. Typography preference?
   → Options: Inter / Plus Jakarta Sans / Outfit / System fonts / Other
   → DEFAULT: Inter
11. Emoji in the interface?
   → Options: None, icons only / Allowed from a list you define
   → DEFAULT: None, icons only

── WORKFLOW & DEPLOYMENT ──
12. Where are you deploying, and on which plan?
    → Options: Vercel / Netlify / AWS / Railway / Self-hosted / Not sure yet
    → DEFAULT: Vercel
13. How do you work with git?
    → Options: Commit directly to main / Feature branches + pull requests
    → And: does a push to main deploy to production?
    → DEFAULT: ask — never assume
14. How are database migrations applied?
    → Options: Database MCP tool / CLI / A tracked runner script / The owner runs each repo file in the dashboard SQL editor / Not decided
    → DEFAULT: migration files in the repo, applied with the platform CLI
15. Which AI coding tools will work on this project?
    → Options: Antigravity / Claude Code / Both
    → DEFAULT: Both (the team is installed for both either way)
```

### Step 4: Apply Interview Answers
Based on the user's responses (or defaults), update the deployed directive files. **Resolve every "or" and every `[CONFIRM: …]` the answers cover** — a placeholder left in a directive describes a project that does not exist, and blocks a release.

1. **`DESIGN_GUIDELINES.md`**: Replace the default color palette, typography, and component examples with the user's brand choices; fill in language, capitalization, locale and the emoji rule. Make sure every class the document mandates exists in the installed framework or is defined in the stylesheet.

2. **`AGENTS.md`**: Update the File Organization section to match the user's framework (e.g., Next.js App Router uses `src/app/`, Vite uses `src/pages/`, SvelteKit uses `src/routes/`), and fill the Mandatory plumbing table as wrappers are created.

3. **`INFRASTRUCTURE.md`**: Fill in the backend provider, deployment platform and plan limits, the git workflow and what a push deploys, and the migration mechanism.

4. **`LEARNINGS.md`**: Fill in the project name and choose its slug.

### Step 5: Offer the Day-One Scaffold
Offer — and on a yes, hand to the `devops-engineer` and `qa-testing-engineer`:
- `typecheck`, `lint`, `test` and migration scripts in `package.json`;
- the team check wired into the build or a pre-push hook (`"prebuild": ".agents/team/team-check.sh"`);
- security headers in the framework config;
- a smoke test of the auth boundary;
- Next.js: the framework's agent-rules feature switched off in the framework config (`agentRules: false`, where the installed version has that option — read its docs). Its dev server otherwise re-adds a block to `AGENTS.md` on every run. A new app is scaffolded into a scratch directory and copied in, because `create-next-app` overwrites an existing `AGENTS.md` outright. A tool-managed block that still appears is left in place.

Projects that skipped this reached hundreds of commits with no automatic gate at all.

### Step 6: Run Initial Discovery & Calibration
Inform the user the team is deployed. Recommend running the `living-docs-keeper` to scan the actual database and `.env.local` to populate `DATABASE_SCHEMA.md` and `INFRASTRUCTURE.md` with real data.

Present the final deployment report:

```markdown
# 🚀 AI Engineering Team Deployed Successfully!

## 📦 Unpacked Assets
- ✅ Team [codename + version from `.agents/team/version`] — 12 agent skills in `.agents/skills/`.
- ✅ Agent Rules (always-on Architect trigger) installed for Antigravity and Claude Code.
- ✅ Foundational Directives bootstrapped and customized.
- 🛡 Guards: `.agents/team/team-check.sh` [wired into: prebuild / pre-push / not yet].
- 📓 Sage (growth-chronicler) is live — learnings are logged as each feature closes.

## 🎨 Design System Configured
- Style: [User's choice or "Modern Minimalist (default)"]
- Primary: [Color]
- Accent: [Color]
- Typography: [Font family]
- CSS: [Tailwind / Vanilla / etc.]
- Language: [Product language, locale, timezone]

## 🔧 Workflow Recorded
- Git: [direct to main / branches]; a push to main [deploys / does not deploy]
- Migrations: [mechanism]
- Hosting: [platform and plan]

## 🧬 Team Learning Loop — Active
Sage is tracking learnings for this project. At each release or milestone, say:
> _"Export team learnings"_ → generates `TEAM_LEARNINGS.md`

Sage copies the export to `~/ai-engineering-team/skill-team-absorber/inbox/` when the team repo is on this machine (otherwise copy it yourself). Then invoke Darwin (team-absorber) there to evolve the team.

## 🧭 Next Steps: Project Calibration
To align the team with your project's actual database and infrastructure:

**Shall I invoke the `living-docs-keeper` to scan your active schema and environment?**
```

---

## 📋 Smart Defaults Reference

When the user is unsure or requests a recommendation, use this configuration:

| Setting | Default Value | Rationale |
|---------|--------------|-----------|
| Framework | Next.js (App Router) | Most popular React framework, excellent DX |
| CSS | Tailwind CSS v4 | Rapid prototyping, consistent utility classes |
| Backend | Supabase | Best-in-class Postgres + Auth + Storage |
| Visual Style | Modern Minimalist | Clean, professional, universally appealing |
| Primary Color | `#1E293B` (Slate 800) | Dark, professional, high readability |
| Accent Color | `#3B82F6` (Blue 500) | Clean, modern, universally recognized |
| Background | `#F8FAFC` (Slate 50) | Light, soft, easy on the eyes |
| Success Color | `#22C55E` (Green 500) | Standard success indicator |
| Warning Color | `#F59E0B` (Amber 500) | Standard caution indicator |
| Danger Color | `#EF4444` (Red 500) | Standard destructive action indicator |
| Typography | Inter | Modern, highly legible, free, great for UI |
| Emoji | None — icons only | The rule projects converged on after repeated sweeps |
| Deployment | Vercel | Best Next.js integration, free tier available |
| Migrations | Files in the repo + platform CLI | Auditable history; nothing applied by hand |
