#!/bin/bash
# ============================================================================
#  Team Check — mechanical guards
#
#  The rules below were all written down as prose in earlier projects and
#  violated anyway. A script does not forget.
#
#  Usage (from anywhere inside the project):
#    .agents/team/team-check.sh              Run all checks; exit 1 on a failure
#    .agents/team/team-check.sh --warn-only  Report, but always exit 0
#
#  Run it at the close of every feature, and wire it into the build or a
#  pre-push hook (e.g. "prebuild": ".agents/team/team-check.sh").
#
#  To exclude paths from every check, list one path prefix per line in
#  .agents/team/check-ignore (lines starting with # are comments).
#
#  This file is deployed by the team's deploy-team.sh and replaced on upgrade.
#  Project-specific checks belong in your own script, not here.
# ============================================================================

WARN_ONLY=false
[ "$1" = "--warn-only" ] && WARN_ONLY=true

RED='\033[0;31m'
GREEN='\033[0;32m'
GOLD='\033[0;33m'
BLUE='\033[0;34m'
NC='\033[0m'

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
case "$SCRIPT_DIR" in
    */.agents/team) ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)" ;;
    *)              ROOT="$(git -C "$PWD" rev-parse --show-toplevel 2>/dev/null || echo "$PWD")" ;;
esac
cd "$ROOT" || exit 2

IGNORE_FILE="${ROOT}/.agents/team/check-ignore"
FAILS=0
WARNS=0
MAX_LINES=12

# Drop ignored paths and build/vendor directories from a list of "path" or "path:line:…" lines.
filter() {
    grep -v -E '^(\./)?(node_modules|\.next|dist|build|out|coverage|\.git|\.claude|\.agents|\.agent)/' |
    if [ -f "$IGNORE_FILE" ]; then
        grep -v -F -f <(grep -v -E '^\s*(#|$)' "$IGNORE_FILE" | sed 's#^\./##') || true
    else
        cat
    fi
}

report() {
    # report <level> <title> <hint> <findings>
    local level="$1" title="$2" hint="$3" findings="$4" count
    if [ -z "$findings" ]; then
        echo -e "  ${GREEN}✓${NC} ${title}"
        return
    fi
    count=$(printf '%s\n' "$findings" | wc -l)
    if [ "$level" = "fail" ]; then
        echo -e "  ${RED}✗${NC} ${title} — ${count} found"
        FAILS=$((FAILS + 1))
    else
        echo -e "  ${GOLD}⚠${NC} ${title} — ${count} found"
        WARNS=$((WARNS + 1))
    fi
    printf '%s\n' "$findings" | head -n "$MAX_LINES" | sed 's/^/      /'
    [ "$count" -gt "$MAX_LINES" ] && echo "      … and $((count - MAX_LINES)) more"
    echo -e "      ${BLUE}→ ${hint}${NC}"
}

skip() {
    echo -e "  ${BLUE}–${NC} $1 (skipped: $2)"
}

SRC_DIRS=()
for d in src app components pages lib; do
    [ -d "$d" ] && SRC_DIRS+=("$d")
done
MIGRATION_DIRS=()
for d in supabase/migrations migrations db/migrations database/migrations; do
    [ -d "$d" ] && MIGRATION_DIRS+=("$d")
done

echo ""
echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${GOLD}  🛡  Team Check — ${ROOT}${NC}"
echo -e "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""

# ── 1. Migration numbering ────────────────────────────────────────────────
if [ ${#MIGRATION_DIRS[@]} -gt 0 ]; then
    found=""
    for d in "${MIGRATION_DIRS[@]}"; do
        files=$(find "$d" -maxdepth 1 -type f -name '*.sql' | sort | filter)
        dupes=$(printf '%s\n' "$files" | sed -E 's#^.*/([0-9]+)[^/]*$#\1#' | grep -E '^[0-9]+$' | sort | uniq -d)
        for p in $dupes; do
            found+="$(printf '%s\n' "$files" | grep -E "/${p}[^/0-9][^/]*\$" | tr '\n' ' ')"$'\n'
        done
    done
    report fail "Migration files have unique number prefixes" \
        "Two files with one prefix run in alphabetical accident order. Renumber the one not yet applied; list already-applied pairs in .agents/team/check-ignore." \
        "$(printf '%s' "$found" | sed '/^$/d')"
else
    skip "Migration files have unique number prefixes" "no migrations directory"
fi

# ── 2. Deliberation residue ───────────────────────────────────────────────
RESIDUE='(--|//|/\*|^[[:space:]]*\*|#)[^"]*\b(Wait,|Let'"'"'s check|Let me check|I should (run|check|verify)|Actually,? (let|I|we)\b|Hmm,)'
if [ ${#SRC_DIRS[@]} -gt 0 ] || [ ${#MIGRATION_DIRS[@]} -gt 0 ]; then
    found=$(grep -rnI -E "$RESIDUE" "${SRC_DIRS[@]}" "${MIGRATION_DIRS[@]}" \
        --include='*.sql' --include='*.ts' --include='*.tsx' --include='*.js' --include='*.jsx' --include='*.mjs' 2>/dev/null | filter | cut -c1-160)
    report fail "No unfinished deliberation left in code or migrations" \
        "A comment that is still thinking marks work that stopped mid-task. Finish or remove it before it ships." \
        "$found"
else
    skip "No unfinished deliberation left in code or migrations" "no source directory"
fi

# ── 3. Secrets in tracked files ───────────────────────────────────────────
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    SECRETS='sbp_[A-Za-z0-9]{20,}|\bsk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{35}|gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|eyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}\.'
    # File names only — never print the match.
    found=$(git grep -l -I -E "$SECRETS" -- . ':!*.lock' ':!package-lock.json' ':!pnpm-lock.yaml' 2>/dev/null | filter)
    report fail "No credentials in tracked files" \
        "Move the value to an environment variable AND rotate it — a secret that reached git is compromised." \
        "$found"
else
    skip "No credentials in tracked files" "not a git repository"
fi

# ── 4. Native browser dialogs ─────────────────────────────────────────────
if [ ${#SRC_DIRS[@]} -gt 0 ]; then
    found=""
    while IFS= read -r file; do
        [ -n "$file" ] || continue
        # A file that defines or imports its own confirm/alert/prompt is not calling the native one.
        if grep -qE '(import|const|let|var|function)[^;]*\b(alert|confirm|prompt)\b' "$file"; then
            hits=$(grep -nE 'window\.(alert|confirm|prompt)\(' "$file")
        else
            hits=$(grep -nE '(^|[^.[:alnum:]_$])(alert|confirm|prompt)\(|window\.(alert|confirm|prompt)\(' "$file")
        fi
        [ -n "$hits" ] && found+="$(printf '%s\n' "$hits" | sed "s#^#${file}:#" | cut -c1-140)"$'\n'
    done < <(grep -rlE '\b(alert|confirm|prompt)\(' "${SRC_DIRS[@]}" --include='*.ts' --include='*.tsx' --include='*.js' --include='*.jsx' 2>/dev/null | filter)
    report fail "No native alert() / confirm() / prompt()" \
        "Use the project's modal or toast component (see DESIGN_GUIDELINES.md)." \
        "$(printf '%s' "$found" | sed '/^$/d')"
else
    skip "No native alert() / confirm() / prompt()" "no source directory"
fi

# ── 5. Classes that resolve to nothing ────────────────────────────────────
if [ ${#SRC_DIRS[@]} -gt 0 ] && grep -q '"tailwindcss"' package.json 2>/dev/null; then
    STYLE_FILES=$(find . -path ./node_modules -prune -o -path ./.next -prune -o -type f \
        \( -name '*.css' -o -name 'tailwind.config.*' \) -print 2>/dev/null)
    defined() {
        [ -n "$STYLE_FILES" ] && printf '%s\n' "$STYLE_FILES" | tr '\n' '\0' | xargs -0 grep -qE "$1" 2>/dev/null
    }
    found=""
    if ! defined 'text-md\b'; then
        found+=$(grep -rnE '\btext-md\b' "${SRC_DIRS[@]}" --include='*.tsx' --include='*.jsx' --include='*.ts' --include='*.js' 2>/dev/null | filter | cut -c1-120)
        [ -n "$found" ] && found+=$'\n'
    fi
    for anim in $(grep -rhoE '\banimate-[a-z][a-z0-9-]*' "${SRC_DIRS[@]}" --include='*.tsx' --include='*.jsx' --include='*.ts' --include='*.js' 2>/dev/null | sort -u); do
        case "$anim" in
            animate-spin|animate-ping|animate-pulse|animate-bounce|animate-none) continue ;;
            animate-in|animate-out)
                # Provided by an animation plugin — only if it is actually installed.
                grep -qE '"(tailwindcss-animate|tw-animate-css)"' package.json 2>/dev/null && continue ;;
        esac
        short="${anim#animate-}"
        if ! defined "(@keyframes[[:space:]]+${short}\b|--animate-${short}\b|\.${anim}\b|['\"]${short}['\"])"; then
            uses=$(grep -rlE "\b${anim}\b" "${SRC_DIRS[@]}" 2>/dev/null | filter | wc -l)
            [ "$uses" -gt 0 ] && found+="${anim} — used in ${uses} file(s), defined nowhere"$'\n'
        fi
    done
    report fail "Every utility class used is defined" \
        "An undefined class fails silently. text-md is not a Tailwind size (use text-sm or text-base); custom animations need a definition in the stylesheet." \
        "$(printf '%s' "$found" | sed '/^$/d')"
else
    skip "Every utility class used is defined" "not a Tailwind project"
fi

# ── 6. Root clutter ───────────────────────────────────────────────────────
found=$(find . -maxdepth 1 \( \
        -name 'check-*.ts' -o -name 'check-*.js' -o -name 'check_*' -o -name 'fix_*' -o -name 'fix-*.js' -o -name 'fix-*.ts' \
        -o -name 'patch*.py' -o -name 'patch*.js' -o -name 'rewrite_*' -o -name 'strip_*' -o -name 'inject_*' \
        -o -name 'apply-*.ts' -o -name 'apply_*' -o -name 'test-*.js' -o -name 'debug*.js' -o -name 'debug*.ts' -o -name 'debug*.py' \
        -o -name 'tmp*' -o -name 'scratch*' -o -name '*.bak' \
    \) -printf '%f\n' 2>/dev/null | sort | filter)
report fail "No stray scripts or scratch files in the project root" \
    "Delete one-off scripts after use, or move the ones worth keeping to scripts/." \
    "$found"

# ── 7. Team files and generated skills ────────────────────────────────────
if [ -f ".agents/team/checksums" ]; then
    found=$(sha256sum -c .agents/team/checksums 2>/dev/null | grep -v ': OK$')
    report fail "Team files are unedited" \
        "Team files are read-only in a project. Put project rules in AGENTS.md; hand general ones to Sage (\"log skill drift\")." \
        "$found"
else
    skip "Team files are unedited" "no .agents/team/checksums"
fi

if [ -f ".agents/rules/project_architect.md" ] && [ -f ".agent/rules/project_architect.md" ]; then
    found=""
    # Compared by checksum: some build images ship without diff/cmp.
    [ "$(sha256sum < .agents/rules/project_architect.md)" = "$(sha256sum < .agent/rules/project_architect.md)" ] || found=".agent/rules/project_architect.md differs from .agents/rules/project_architect.md"
    report fail "Always-on rule is identical in .agents/ and .agent/" "Re-run the team's deploy-team.sh." "$found"
fi

if [ -x ".agents/team/sync-skills.sh" ]; then
    found=""
    .agents/team/sync-skills.sh --check >/dev/null 2>&1 || found=".claude/skills/ is missing or out of date"
    report warn "Claude Code skills are generated" "Run .agents/team/sync-skills.sh (needed once after a fresh clone)." "$found"
fi

# ── 8. Directives still carrying template placeholders ────────────────────
found=$(grep -nE '\[CONFIRM|Run `?living-docs-keeper`? to|Run the living-docs-keeper to populate|\(Run living-docs-keeper to populate\)' \
    AGENTS.md DATABASE_SCHEMA.md DESIGN_GUIDELINES.md INFRASTRUCTURE.md LEARNINGS.md 2>/dev/null | cut -c1-140)
report warn "Directives are calibrated (no template placeholders left)" \
    "Fill these in — ask Iris (living-docs-keeper). A release is blocked while any remain." \
    "$found"

# ── 9. Work in flight ─────────────────────────────────────────────────────
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    found=$(git status --porcelain 2>/dev/null | grep -v -E '^\?\? ' | cut -c1-120)
    report warn "No uncommitted changes to tracked files" \
        "State these at the end of the session, or commit them — uncommitted fixes get forgotten." \
        "$found"
fi

# ── 10. 'use server' files export only async functions ────────────────────
if [ ${#SRC_DIRS[@]} -gt 0 ] && grep -q '"next"' package.json 2>/dev/null; then
    found=""
    while IFS= read -r file; do
        [ -n "$file" ] || continue
        # Only files whose first statement is the directive (function-level directives are not checked).
        first=$(grep -v -E '^[[:space:]]*($|//|/\*|\*)' "$file" | head -n 1)
        printf '%s' "$first" | grep -qE "^[[:space:]]*[\"']use server[\"']" || continue
        hits=$(grep -nE "^export[[:space:]]+((const|let|var)[[:space:]]+[A-Za-z0-9_\$]+([[:space:]]*:[^=]+)?[[:space:]]*=[[:space:]]*([\"'\`0-9{[(]|new[[:space:]]|(true|false|null)\b)|(default[[:space:]]+)?function\b|class\b|\*|\{[^}]*\}[[:space:]]*from\b)" "$file")
        [ -n "$hits" ] && found+="$(printf '%s\n' "$hits" | sed "s#^#${file}:#" | cut -c1-140)"$'\n'
    done < <(grep -rlE "^[[:space:]]*[\"']use server[\"']" "${SRC_DIRS[@]}" --include='*.ts' --include='*.tsx' --include='*.js' --include='*.jsx' 2>/dev/null | filter)
    report fail "'use server' files export only async functions" \
        "A constant, a sync helper or a re-export in a 'use server' file passes type-check and lint and fails the production build. Move it to a plain module." \
        "$(printf '%s' "$found" | sed '/^$/d')"
else
    skip "'use server' files export only async functions" "not a Next.js project"
fi

# ── 11. File size ─────────────────────────────────────────────────────────
if [ ${#SRC_DIRS[@]} -gt 0 ]; then
    found=$(find "${SRC_DIRS[@]}" -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.js' -o -name '*.jsx' \) \
        ! -name '*.d.ts' ! -name '*.generated.*' ! -name '*.gen.*' ! -name 'database.types.ts' 2>/dev/null | filter |
        while IFS= read -r file; do
            lines=$(wc -l < "$file")
            [ "$lines" -gt 1000 ] && echo "${file} — ${lines} lines"
        done)
    report warn "No source file is past 1,000 lines" \
        "Split it into a controller, a types file and sub-components per concern. List generated files in .agents/team/check-ignore." \
        "$found"
else
    skip "No source file is past 1,000 lines" "no source directory"
fi

# ── Result ────────────────────────────────────────────────────────────────
echo ""
if [ "$FAILS" -eq 0 ]; then
    echo -e "  ${GREEN}Team check passed${NC} (${WARNS} warning(s))"
    echo ""
    exit 0
fi
echo -e "  ${RED}Team check failed${NC}: ${FAILS} check(s) failed, ${WARNS} warning(s)"
echo ""
[ "$WARN_ONLY" = true ] && exit 0
exit 1
