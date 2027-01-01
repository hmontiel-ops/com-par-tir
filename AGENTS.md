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
| Database client (browser) | `src/utils/supabase/client.ts` | constructing a client inline |
| Database client (server) | `src/utils/supabase/server.ts` | copy-pasting the cookie boilerplate |
| Database client (request proxy) | `src/utils/supabase/proxy.ts` | calling `createServerClient` directly in `src/proxy.ts` |
| Privileged / service-role client | `src/utils/supabase/admin.ts` *(server-only module, `import 'server-only'`)* | importing it from client code |
| Current user (server) | `src/utils/auth/session.ts` *(verifies via `supabase.auth.getUser()`)* | trusting an unverified cookie session |
| Anonymous session bootstrap (browser) | `src/utils/auth/anonymous.ts` | calling `signInAnonymously()` inline in components |
| Room RPCs & snapshots (browser) | `src/utils/game/rooms.ts` | calling `supabase.rpc` or raw room queries in components |
| Route access allowlist | `src/utils/auth/routes.ts` *(used by `src/proxy.ts`)* | duplicating public path checks |
| Outbound HTTP | `src/utils/http/client.ts` *(wrapper with timeout and retries)* | bare `fetch` to an external host |
| QR code generation | `src/utils/game/qr.ts` *(declarative matrix wrapper over `qrcode`)* | importing `qrcode` inline or using `dangerouslySetInnerHTML` |
| Comic, drawing & Instagram exports | `src/utils/game/comicExport.ts` *(Canvas 2D `1080px` strip, `1080×1240` single drawing, and IG Story/Carousel PNGs)* | rendering export canvases or `URL.createObjectURL` downloads inline in components |
| Usage stats auth & summary (server) | `src/utils/auth/statsAdmin.ts` *(server-only `ADMIN_STATS_KEY` guard + `get_usage_stats_summary` RPC loader)* | reading `ADMIN_STATS_KEY`, signing cookies, or querying `usage_events` inline |
| Sound & haptic cues | `src/utils/game/sound.ts` *(muteable Web Audio + `navigator.vibrate` wrapper)* | constructing `AudioContext` or calling `navigator.vibrate` inline |
| Device drawing preferences | `src/utils/game/preferences.ts` *(SSR-safe `useSyncExternalStore` + `localStorage` wrapper for `Modo sencillo`)* | reading `cpt_simple_mode` or `window.localStorage` inline in components |
| *(each external API / LLM)* | *(its wrapper)* | building URLs or payloads at the call site |

## Project Rules

Rules specific to this project that every change must respect. Keep each to one or two sentences; the reasoning and the incident behind it belong in `LEARNINGS.md`.

- All user-facing copy is in Spanish (`es-MX`, sentence case) with browser auto-translate disabled (`lang="es-MX"`, `translate="no"`); use `lucide-react` icons only, no emoji in UI chrome, and reject emoji characters in player prompts and guesses on both client and server.
- Never poll for lobby, round, or reveal state; use Supabase Realtime so waiting screens trigger zero serverless invocations.
- Turn ownership and round advancement are decided exclusively on the server (atomic Postgres RPCs); never trust client-supplied `notebook_id` or `round_number`.
- Store drawings as compact vector stroke payloads rather than raster uploads processed by `next/image`.

## Audit Scope

What "audit the app" checks here **in addition to** the team's standing audit (production domain, critical user flows, compliance requirements).

- Mobile drawing ergonomics (`375px–430px` viewports, `touch-action: none` isolated to `<canvas>`, 44px+ tap targets, zero horizontal overflow).
- Anonymous room isolation (no `USING (true)` policies; players cannot read or submit to rooms/notebooks they do not belong to).
- Multiplayer resilience (simultaneous final-turn submissions, mobile tab sleep/reconnect recovery, odd/even player counts, and mid-game player dropout / host skip).

## File Organization

- `src/app/` - Next.js App Router pages, layouts, and Route Handlers.
- `src/components/` - Reusable UI primitives and game components.
- `src/utils/` - Deterministic execution tools (Supabase clients, session helpers, game rotation logic).
- `supabase/migrations/` - Numbered, idempotent PostgreSQL migrations (single source of truth).
- `DATABASE_SCHEMA.md` - Primary database directive (tables, stored procedures, RLS posture and policies).
- `DESIGN_GUIDELINES.md` - Visual styling, color palette, typography, shared components, forbidden patterns.
- `INFRASTRUCTURE.md` - Environments, git workflow, migrations, external services and plan limits.
- `LEARNINGS.md` - What this project has taught the team (maintained by the Growth Chronicler).
- `.agents/` - The engineering team (read-only here): `skills/`, `rules/`, `team/`.
- `.env.local` - Environment variables (Never commit this).

Keep this file to rules, the plumbing table and one-line pointers. How a feature behaves belongs in `INFRASTRUCTURE.md`.

Be pragmatic. Be reliable. Self-anneal.

<!-- Tool-managed blocks (e.g. a framework's agent rules) may be appended below this line. Leave them in place. -->
