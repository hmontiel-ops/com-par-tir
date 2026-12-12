# Database Schema Directive

This document defines the PostgreSQL schema for this project.
**CRITICAL:** Never hallucinate columns. Always reference this schema when writing database queries — and where the project generates types from the database, trust those over this document.

> **Note:** This file is populated by the `living-docs-keeper` agent after scanning the active database, and updated in the same commit as every migration. If this is a new project, run the living-docs-keeper to populate this document.

## RLS Posture

- **Authorization boundary**: `[CONFIRM: the database (policies enforce every rule) / the server layer (policies are a backstop)]`
- **Default**: deny. Every table has RLS enabled and an explicit policy for each command the application performs.
- **Forbidden**: `USING (true)` policies, policies for the anonymous role "to simplify development", and blanket `FOR ALL` policies beside stricter ones (permissive policies combine with OR).
- **Rule for future migrations**: a new table ships with its policies, its audit trigger and its foreign-key indexes in the migration that creates it.

## Tables

*(No tables documented yet. Run `living-docs-keeper` to scan the active database and populate this section.)*

For each table: columns and types; constraints; indexes; triggers; and a one-line **RLS summary** (who may select / insert / update / delete).

## Views

*(None documented yet.)* For each view: what it reads, and its security mode (views should run with the caller's rights).

## Stored Procedures (RPCs)

*(No RPCs documented yet.)*

| Function | Purpose | Security mode | `EXECUTE` granted to | Called by |
|----------|---------|---------------|----------------------|-----------|

## Accepted Advisor Findings

Findings from the database's security and performance advisors that are deliberately left open, with the reason — so later audits do not re-litigate them.

| Finding | Object | Why it is accepted | Date |
|---------|--------|--------------------|------|

## Querying Guidelines
1. **Joins:** When fetching related data, use your ORM's relation syntax or explicit joins.
2. **Null Values:** Empty strings should be explicitly converted to `null` for Numeric/Integer columns before upserting.
3. **Audit Trails:** If an audit/log table exists, treat it as append-only — never delete records. It is the recovery mechanism of record.
4. **Ordering:** Every multi-row read has an explicit `ORDER BY` ending in a unique tie-breaker. Embedded/related rows come back in no guaranteed order.
5. **Row caps:** Data APIs cap responses silently. Any read that can exceed the cap pages until exhausted.
6. **Dates:** Calendar-date columns are written in the organisation's timezone, never from a UTC instant. Reports filter on business dates, not on `created_at`.
7. **Empties:** A nullable or array column has several "empty" forms (NULL, `[]`, `{}`, rows older than the column). Predicates handle all of them.
8. **Stored labels are data:** Never rename a stored status or label to change how it reads; change the display.
