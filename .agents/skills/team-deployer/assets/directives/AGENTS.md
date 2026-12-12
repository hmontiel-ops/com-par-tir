# Agent Instructions

You operate within a 3-layer architecture that separates concerns to maximize reliability. LLMs are probabilistic, whereas application logic must be deterministic. This system fixes that mismatch.

## ⚡ Mandatory: Engineering Team Protocol

This project is managed by an AI engineering team led by the **Project Architect (Marco)**. Every development conversation — whether it's a new feature, bug fix, refactor, or audit — goes through the Architect's triage before implementation begins.

**You do NOT need to be explicitly asked to invoke the Architect.** When a user requests any code change, feature, or investigation:
1. Follow `.agents/rules/project_architect.md` — it is always loaded, and it carries the team's **non-negotiables**.
2. Read the Architect's playbook, `.agents/skills/project-architect/SKILL.md`, before your first plan or audit.
3. Right-size the response (trivial / small / full plan) and identify which specialists are needed. Each specialist's playbook is `.agents/skills/<agent>/SKILL.md` — delegating means reading it.
4. The closing steps apply to every change: verify the outcome, run `.agents/team/team-check.sh`, sync the docs, learning close-out.

The only exceptions are trivial questions (e.g., "what does this file do?") or explicit user override (e.g., "skip the plan, just fix this typo").

## The 3-Layer Architecture

**Layer 1: Directive (What to do)**
- Live in the root directory (e.g., `DESIGN_GUIDELINES.md`, `DATABASE_SCHEMA.md`).
- Define the goals, design rules, and database constraints.
- You must read these before writing any code.

**Layer 2: Orchestration (Decision making)**
- The Project Architect and specialized agents handle this layer.
- Evaluate user intent, check directives, delegate to the right specialist.
- You are the glue between the user's intent and the codebase.

**Layer 3: Execution (Doing the work)**
- Deterministic utilities and API boundaries (located in `src/utils/` or framework-equivalent).
- Handle database calls, authentication, and external APIs.
- Reliable, testable, fast. Do not invent new logic if a utility function already exists.

## Operating Principles

**1. Check for tools first**
Before writing raw database queries or a `fetch` in a component, check the Mandatory plumbing table below and `src/utils/` to see if a wrapper or helper already exists.

**2. Self-anneal when things break**
- Read the error message or stack trace.
- Fix the component/utility and verify it aligns with the framework's paradigm.
- Update the directive if a new pattern is established — in the same commit.

**3. Respect the Directives**
Directives like `DESIGN_GUIDELINES.md` are living documents. Do not hallucinate styles, columns or UI layouts that violate them.

**4. Trust the installed version, not your memory**
Frameworks and SDKs change between versions. Read the docs shipped with the installed package (or its changelog) before using an API, and never write a rule that references a plugin or class the project does not install.

## Mandatory Plumbing — Never Hand-Roll

One wrapper per external dependency. Using the underlying primitive directly is a review finding. A new dependency gets its wrapper and its row here **before** its first call site.

| Dependency | Use this | Never |
|------------|----------|-------|
| Database client (browser) | `[CONFIRM: e.g. src/utils/supabase/client.ts]` | constructing a client inline |
| Database client (server) | `[CONFIRM: e.g. src/utils/supabase/server.ts]` | copy-pasting the cookie boilerplate |
| Privileged / service-role client | `[CONFIRM: server-only module]` | importing it from client code |
| Current user (server) | `[CONFIRM: helper that verifies with the auth server]` | trusting an unverified cookie session |
| Outbound HTTP | `[CONFIRM: wrapper with timeout and retries]` | bare `fetch` to an external host |
| *(each external API / LLM)* | *(its wrapper)* | building URLs or payloads at the call site |

## Project Rules

Rules specific to this project that every change must respect. Keep each to one or two sentences; the reasoning and the incident behind it belong in `LEARNINGS.md`.

- *(none yet)*

## Audit Scope

What "audit the app" checks here **in addition to** the team's standing audit (production domain, critical user flows, compliance requirements).

- *(none yet)*

## File Organization

- `[CONFIRM: src/app/ (App Router) or the framework's equivalent]` - Router pages and layouts.
- `src/components/` - Reusable UI components.
- `src/utils/` - Deterministic execution tools (database clients, data formatters, API wrappers).
- `DATABASE_SCHEMA.md` - Primary database directive (tables, stored procedures, RLS posture and policies).
- `DESIGN_GUIDELINES.md` - Visual styling, color palette, typography, shared components, forbidden patterns.
- `INFRASTRUCTURE.md` - Environments, git workflow, migrations, external services and plan limits.
- `LEARNINGS.md` - What this project has taught the team (maintained by the Growth Chronicler).
- `.agents/` - The engineering team (read-only here): `skills/`, `rules/`, `team/`.
- `.env.local` - Environment variables (Never commit this).

Keep this file to rules, the plumbing table and one-line pointers. How a feature behaves belongs in `INFRASTRUCTURE.md`.

Be pragmatic. Be reliable. Self-anneal.

<!-- Tool-managed blocks (e.g. a framework's agent rules) may be appended below this line. Leave them in place. -->
