# Infrastructure Documentation

This document maintains the active infrastructure topology, authentication mechanisms, and external dependencies for this project. It records names and procedures — **never secret values**.

> **Note:** This file is populated by the `living-docs-keeper` agent after scanning `.env.local` and the active backend, and updated in the same commit as any change it describes. Run the living-docs-keeper to populate this document.

## Backend

- **Provider**: `[CONFIRM: e.g., Supabase, Firebase, custom API]`
- **Project URL**: `[CONFIRM: your-project-url]`
- **Auth Provider**: `[CONFIRM: e.g., Email/Password, Google OAuth, Auth0]`

## Git Workflow & Deploys

- **Workflow**: `[CONFIRM: commit directly to main / feature branches + pull requests]`
- **What a push deploys**: `[CONFIRM: e.g., push to main = production deploy]`
- **Automatic guards**: `[CONFIRM: where typecheck, lint and .agents/team/team-check.sh run — prebuild / pre-push hook / CI]`
- **Release mode**: `[CONFIRM: versioned releases / cadence releases]`

## Migrations

- **Mechanism**: `[CONFIRM: database MCP tool / CLI (e.g. supabase db push) / tracked runner script / owner runs the repo file in the dashboard SQL editor — then the ledger below is kept by hand and every file ends with a verification query]`
- **Command**: `[CONFIRM]`
- **Rule**: migration files in the repo are the single source of truth; nothing reaches the database by hand.

| Migration | Applied to production | Notes |
|-----------|-----------------------|-------|
| *(ledger of applied vs pending — or state where the runner records it)* | — | — |

## Access Control Model

- **Public routes** (everything else requires a session): `[CONFIRM: list — exact paths or trailing-slash prefixes]`
- **Where authorization is enforced**: `[CONFIRM: see DATABASE_SCHEMA.md → RLS posture]`
- **Roles / capabilities**: `[CONFIRM: where they are defined]`

## Environment Variables

| Key | Purpose | Exposure (client / server-only) | Required for |
| :--- | :--- | :--- | :--- |
| *(Run living-docs-keeper to populate)* | — | — | — |

## External Services & Plan Limits

| Service | Used for | Wrapper | Plan limit | What happens at the cap |
| :--- | :--- | :--- | :--- | :--- |
| *(none documented yet)* | — | — | — | — |

Include the host itself: function invocations and CPU, image transformations, egress, storage.

## Scheduled Jobs

| Job | Schedule (with timezone) | Auth | Max duration | Retention |
| :--- | :--- | :--- | :--- | :--- |
| *(none documented yet)* | — | — | — | — |

## Deployed Edge Functions / Serverless / API Routes

| Function or route | Purpose | Auth Required |
| :--- | :--- | :--- |
| *(none documented yet)* | — | — |

## Deployment

- **Platform**: `[CONFIRM: e.g., Vercel, Netlify, AWS]`
- **Production URL**: `[CONFIRM: your-production-url]`
- **Preview Deploys**: `[CONFIRM: yes/no]`
- **Rendering**: which routes are static, which are dynamic, and the caching rules — `[CONFIRM]`

## Runbooks

| Runbook | Covers | Last verified |
| :--- | :--- | :--- |
| *(none yet — see `docs/runbooks/`)* | — | — |

## Pending Manual Operations

Steps a human must still perform outside the repo (apply a migration, flip a console setting, change a host env var, rotate or revoke a credential). A row stays until someone confirms it done.

| Operation | Why | Owner | Status |
| :--- | :--- | :--- | :--- |
| *(none)* | — | — | — |
