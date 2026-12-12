@AGENTS.md

<!-- BEGIN:ai-engineering-team -->
# Engineering team — Claude Code adapter

This project is tool-agnostic. The engineering team protocol is defined **once**, in
`.agents/rules/project_architect.md`, which Antigravity loads as an always-on rule.
The import below makes the same rule always-on in Claude Code. **Edit nothing between these
markers** — `deploy-team.sh` rewrites this block on every team upgrade.

@.agents/rules/project_architect.md

If the file above was not inlined, read `.agents/rules/project_architect.md` now — it defines
the Marco persona, the non-negotiables, the team roster, and Modes A and B. Follow it exactly.

## Claude Code specifics

- The team's skills live in `.agents/skills/<name>/SKILL.md` (tracked in git, read natively by
  Antigravity). Claude Code reads a generated copy in `.claude/skills/`, which is git-ignored.
  - After a fresh clone, or if a teammate is missing: run `.agents/team/sync-skills.sh`
  - To detect drift without writing: `.agents/team/sync-skills.sh --check`
- Team files (`.agents/skills/`, `.agents/rules/`, `.agents/team/`) are read-only in this project.
  Project rules go in `AGENTS.md`; general lessons go to the `growth-chronicler` skill.
- Project directives — `AGENTS.md`, `DATABASE_SCHEMA.md`, `DESIGN_GUIDELINES.md`,
  `INFRASTRUCTURE.md` — are shared by both tools and are the single source of truth for
  architecture, schema, design, and infrastructure.
- Guards: `.agents/team/team-check.sh`. Team release: `.agents/team/version`.
<!-- END:ai-engineering-team -->
