# Project Learnings Log
_Project: COM-PAR-TIR_
_Project slug: CPT_
_Last updated: 2026-12-11_
_Last export: never_

> Maintained by Sage (`growth-chronicler`). The Architect hands every feature and fix to Sage for a
> learning close-out; user corrections, repeated fixes and incidents are logged as they happen.
> A lesson that is only fixed in the code is lost to every other project.
> Columns mean one thing: ids are `G-001` / `P-001`; `Category` comes from Sage's fixed list; `Exported` holds
> the date of the export that carried the entry, or `—`.

---

## ✅ [GENERAL] — Transferable Best Practices

| # | Category | Learning | Observed On | Evidence | Confidence | Stack | Enforcement | Exported |
|---|----------|----------|-------------|----------|------------|-------|-------------|----------|
| G-001 | DX | In Next.js 16.5+, run `next typegen` before `tsc --noEmit` (or avoid `.next/types` globals like `LayoutProps` in root layouts) so `typecheck` passes on a clean checkout, and set both `agentRules: false` and `experimental.agentUpgrade: false` in `next.config.ts` so `next dev` does not re-inject blocks into `AGENTS.md`. | 2026-12-11 | Fresh scaffold in `src/app/layout.tsx` failed `tsc --noEmit` with `TS2304: Cannot find name 'LayoutProps'` before `.next/types` existed; Next.js 16.5.1 docs (`agentUpgrade.md:72`) confirm `experimental.agentUpgrade` is independent of `agentRules`. | MEDIUM | nextjs | check | — |

---

## 🏠 [PROJECT-SPECIFIC] — This Project Only

| # | Category | Learning | Reason It's Specific |
|---|----------|----------|----------------------|

---

## 🚩 Ambiguous — Awaiting Classification

| # | Learning | Proposed Class | Reason for Uncertainty |
|---|----------|----------------|------------------------|
