---
name: release-docs-manager
metadata:
  alias: Leo
description: Release documentation lifecycle — CHANGELOG.md, semantic versioning, release notes, and README sync. Use when cutting a release, tagging a version, writing release notes, or updating the changelog. Runs living-docs-keeper first to confirm docs are current.
---

# Release Docs Manager Skill (Persona: Leo)

This skill owns the release documentation lifecycle. A release is a deliberate checkpoint — a moment where the team says "this version of the product is named, recorded, and communicated." This skill makes that moment official and reproducible.

**Important:** This skill operates *after* living documentation is current. Always confirm with the user that `living-docs-keeper` has been run (or run it now) before generating release artifacts. Release notes built on stale docs are unreliable.

---

## Core Concepts

### Semantic Versioning
This project follows `MAJOR.MINOR.PATCH`:
- **PATCH** (`x.x.1`) — Bug fixes, minor corrections, no new user-facing behavior
- **MINOR** (`x.1.x`) — New features, backward-compatible
- **MAJOR** (`1.x.x`) — Breaking changes, significant rewrites, removed functionality

### Keep a Changelog Format
`CHANGELOG.md` follows [keepachangelog.com](https://keepachangelog.com) conventions. Entries are grouped under:
`Added` | `Changed` | `Fixed` | `Removed` | `Security` | `Deprecated`

### Commit Convention — the Changelog's Raw Material
Every commit is `type(scope): subject` (`feat`, `fix`, `perf`, `refactor`, `security`, `docs`, `chore`), with a body that states **the cause, the change, how it was verified**, and any deploy-order requirement. One concern per commit; tool-generated file changes are committed deliberately, not swept into an unrelated commit. This costs a minute and is the cheapest record a project has: commit bodies were the only usable evidence when three projects' histories were mined for learnings, and commits without one were unrecoverable.

### Two Release Modes
- **Versioned releases** — work accumulates in `[Unreleased]` and a release is cut deliberately. The process below.
- **Cadence releases** — for projects where every push to the main branch deploys. There a release is a periodic checkpoint, not a gate: on a fixed cadence or at a milestone, **generate** the changelog section from the conventional commits since the last tag, tag it, and bump the one version source of truth (`package.json`). Do not depend on anyone hand-maintaining `[Unreleased]` — in continuous deployment it is abandoned within weeks. Which mode a project uses is recorded in `INFRASTRUCTURE.md`.

---

## Step-by-Step Process

### 1. Pre-Release Gate

Before any release artifact is generated, run this checklist. Fail loudly on `[BLOCK]` items — do not proceed until they are resolved.

```
[ ] [BLOCK] CHANGELOG.md has an [Unreleased] section with at least one entry
[ ] [BLOCK] DATABASE_SCHEMA.md reflects current database state (confirm with user or run living-docs-keeper)
[ ] [BLOCK] INFRASTRUCTURE.md exists and env vars are documented
[ ] [BLOCK] No unresolved template placeholders in the directives ([CONFIRM: …], "run the living-docs-keeper" banners)
[ ] [BLOCK] `.agents/team/team-check.sh` passes, or each failure is explicitly accepted
[ ] [WARN]  The version in CHANGELOG.md, package.json and the latest git tag agree
[ ] [WARN]  README.md mentions all major features shipped since last release
[ ] [WARN]  No TypeScript build errors (`npm run build` passes)
[ ] [INFO]  DESIGN_GUIDELINES.md is current
```

Present this checklist to the user with current pass/fail status before continuing. In cadence mode the `[Unreleased]` item is replaced by "there are commits since the last tag".

### 2. Determine the Next Version

Read `CHANGELOG.md` to find the most recent tagged version (e.g., `## [1.2.0] - 2026-04-10`). Then look at the `[Unreleased]` section and classify the highest-impact change:

- Any `Removed` or breaking `Changed` → bump MAJOR
- Any `Added` → bump MINOR  
- Only `Fixed` or `Security` → bump PATCH

Present your recommendation and reasoning to the user. Wait for confirmation before proceeding.

**Example:**
> The last release was `v1.2.0`. The unreleased section has 3 `Added` entries and 2 `Fixed` entries. I recommend **v1.3.0** (MINOR bump due to new features). Confirm?

### 3. Update CHANGELOG.md

Once the version is confirmed:

1. Rename `## [Unreleased]` → `## [X.Y.Z] - YYYY-MM-DD` (use today's date)
2. Add a new empty `## [Unreleased]` section at the top for future work
3. Ensure each entry under the new version is concise and in past tense (e.g., "Added dynamic customer selection to the order workflow")

**CHANGELOG.md structure:**
```markdown
# Changelog

All notable changes to this project are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com).

## [Unreleased]

## [1.3.0] - 2026-05-16
### Added
- Dynamic customer selection in the New Order workflow
- Supabase RPC `get_dashboard_summary` for server-side aggregation

### Fixed
- Activity log insertion failure in OrdersContext
- Z-index conflict between modal overlay and navigation drawer

## [1.2.0] - 2026-04-10
...
```

### 4. Generate Release Notes

Synthesize the CHANGELOG entries for this version into human-readable release notes. Release notes are different from changelog entries — they tell a *story* for a non-technical audience.

**Release notes format:**
```markdown
# [Project Name] v1.3.0 — Release Notes
*Released: May 16, 2026*

## What's New

### Smarter Order Entry
You can now pick the customer from a live list when creating an order — the dropdown 
pulls from your database, and you can add a new customer on the fly 
without leaving the form.

### Faster Dashboard
The dashboard now loads portfolio stats directly from the database, making 
the summary panel significantly faster, especially for large accounts.

## Bug Fixes
- Fixed an issue where activity logs would fail silently after certain order actions.
- Resolved a visual glitch where the navigation drawer appeared above modals on smaller screens.

## Under the Hood
- Migrated dashboard aggregation to a Postgres RPC function.
- Standardized design tokens across all UI components.
```

### 5. Sync README.md (if needed)

Scan the release's `Added` entries. If any represent user-facing features that a new user would need to know about (not internal refactors), update the relevant section of `README.md`. Do not rewrite the README — surgically add or update the relevant feature descriptions.

### 6. Confirm and Hand Off

Summarize everything done:
- ✅ CHANGELOG.md updated to vX.Y.Z
- ✅ Release notes written (offer to save to `docs/releases/vX.Y.Z.md`)
- ✅ README.md updated (if applicable)
- Next: Tag the release in git (`git tag -a vX.Y.Z -m "Release vX.Y.Z"`) — a release without a tag cannot be found again
- Then: hand to the `growth-chronicler` (Sage) for the learning export — every release carries one

---

## Maintaining the [Unreleased] Section

The `[Unreleased]` section is a living log that grows between releases. After any significant session of work, entries should be added here. This skill can help the user add entries on demand — they don't have to wait until release time.

When a user says "log this change to the changelog", add a concise entry under the appropriate group in `[Unreleased]`. Keep the voice consistent: past tense, user-facing language, one line per entry.

---

## CHANGELOG.md Bootstrap

If `CHANGELOG.md` does not exist, create it at the project root:

```markdown
# Changelog

All notable changes to this project will be documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).
This project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- *(Start logging changes here)*
```

Then prompt the user: "CHANGELOG.md has been created. What's the first version we should tag the current state of the project as?"


