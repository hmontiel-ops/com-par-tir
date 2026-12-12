#!/bin/bash
# ============================================================================
#  Team Skill Sync
#  Generates the per-tool skill directories from the team's skill sources.
#
#  Usage:
#    sync-skills.sh              Regenerate
#    sync-skills.sh --check      Report drift without writing (exit 1 if stale)
#    sync-skills.sh --export DIR Write the staged skills to DIR and stop
#                                (used by deploy-team.sh)
#
#  Two places this script runs:
#
#    In the TEAM REPO (script at the repo root)
#      Source of truth: skill-*/SKILL_*.md
#      Generates:       .claude/skills/<name>/   (Claude Code)
#                       .agents/skills/<name>/   (Antigravity)
#      Both are git-ignored build outputs there.
#
#    In a PROJECT (script at .agents/team/sync-skills.sh)
#      Source of truth: .agents/skills/<name>/SKILL.md — the deployed team,
#                       tracked in git, read natively by Antigravity
#      Generates:       .claude/skills/<name>/   (Claude Code, git-ignored)
#
#  A skill's directory name is always its frontmatter `name:`.
#  Only directories this script generated (listed in <target>/.team-skills)
#  are ever replaced or removed — skills you added yourself are left alone.
# ============================================================================

set -e

MODE_ARG="${1:-}"
EXPORT_DIR=""
CHECK_ONLY=false
case "$MODE_ARG" in
    --check) CHECK_ONLY=true ;;
    --export)
        EXPORT_DIR="${2:-}"
        if [ -z "$EXPORT_DIR" ]; then
            echo "Usage: sync-skills.sh --export DIR" >&2
            exit 2
        fi
        ;;
esac

GREEN='\033[0;32m'
GOLD='\033[0;33m'
BLUE='\033[0;34m'
NC='\033[0m'

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
case "$SCRIPT_DIR" in
    */.agents/team)
        ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
        LAYOUT="project"
        TARGETS=("${ROOT}/.claude/skills")
        SOURCE_LABEL=".agents/skills/"
        ;;
    *)
        ROOT="$SCRIPT_DIR"
        LAYOUT="source"
        TARGETS=("${ROOT}/.claude/skills" "${ROOT}/.agents/skills")
        SOURCE_LABEL="skill-*/SKILL_*.md"
        ;;
esac

# Sub-directories that hold a skill's working data, not part of the skill itself.
DATA_DIRS=("inbox" "absorption-log")

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

say() {
    [ -n "$EXPORT_DIR" ] || echo -e "$@"
}

say ""
say "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
if [ "$CHECK_ONLY" = true ]; then
    say "${GOLD}  🔎 Checking generated skills against ${SOURCE_LABEL}${NC}"
else
    say "${GOLD}  🔄 Syncing team skills from ${SOURCE_LABEL}${NC}"
fi
say "${BLUE}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
say ""

# ── Stage the skills ──────────────────────────────────────────────────────
NAMES=()
if [ "$LAYOUT" = "source" ]; then
    for src_dir in "${ROOT}"/skill-*/; do
        [ -d "$src_dir" ] || continue
        src="$(basename "$src_dir")"

        skill_md=$(find "$src_dir" -maxdepth 1 -name "SKILL_*.md" | head -1)
        if [ -z "$skill_md" ]; then
            say "  ${GOLD}⚠${NC} ${src} has no SKILL_*.md — skipped"
            continue
        fi

        # The install directory is the frontmatter `name:`, not the source
        # directory name (e.g. skill-security-advisor → security-infrastructure-advisor).
        name=$(awk -F': *' '/^name: /{print $2; exit}' "$skill_md")
        if [ -z "$name" ]; then
            say "  ${GOLD}⚠${NC} ${src} has no name: in frontmatter — skipped"
            continue
        fi

        mkdir -p "${STAGE}/${name}"
        cp "$skill_md" "${STAGE}/${name}/SKILL.md"

        # Carry over supporting directories (assets, scripts, references, agents).
        for extra in "$src_dir"*/; do
            [ -d "$extra" ] || continue
            skip=false
            for data_dir in "${DATA_DIRS[@]}"; do
                [ "$(basename "$extra")" = "$data_dir" ] && skip=true
            done
            [ "$skip" = true ] && continue
            cp -r "$extra" "${STAGE}/${name}/"
        done
        # Carry over sibling files a skill may reference (e.g. LICENSE.txt).
        for extra in "$src_dir"*; do
            [ -f "$extra" ] || continue
            case "$(basename "$extra")" in
                SKILL_*.md) continue ;;
            esac
            cp "$extra" "${STAGE}/${name}/"
        done

        NAMES+=("$name")
        # name <TAB> source directory — lets deploy-team.sh map one to the other.
        printf '%s\t%s\n' "$name" "$src" >> "${STAGE}/.sources"
        { [ "$CHECK_ONLY" = true ] || [ -n "$EXPORT_DIR" ]; } || echo -e "  ${GREEN}✓${NC} ${src} → ${BLUE}${name}${NC}"
    done
else
    LIST="${SCRIPT_DIR}/skills.list"
    if [ ! -f "$LIST" ]; then
        echo -e "  ${GOLD}⚠ ${LIST} not found — re-run the team's deploy-team.sh on this project.${NC}"
        exit 1
    fi
    while IFS= read -r name; do
        case "$name" in
            ""|*/*|.*) continue ;;
        esac
        if [ ! -f "${ROOT}/.agents/skills/${name}/SKILL.md" ]; then
            say "  ${GOLD}⚠${NC} .agents/skills/${name}/SKILL.md is missing — skipped"
            continue
        fi
        cp -r "${ROOT}/.agents/skills/${name}" "${STAGE}/${name}"
        NAMES+=("$name")
        [ "$CHECK_ONLY" = true ] || echo -e "  ${GREEN}✓${NC} ${name}"
    done < "$LIST"
fi
find "$STAGE" -name "__pycache__" -type d -prune -exec rm -rf {} +

# ── Export mode (deploy-team.sh) ──────────────────────────────────────────
if [ -n "$EXPORT_DIR" ]; then
    mkdir -p "$EXPORT_DIR"
    cp -r "${STAGE}/." "$EXPORT_DIR/"
    exit 0
fi

# ── Cross-tool consistency check ──────────────────────────────────────────
# The always-on rule is installed in BOTH .agents/ and .agent/ (older
# Antigravity versions read the latter). They must be identical.
RULE_A="${ROOT}/.agents/rules/project_architect.md"
RULE_B="${ROOT}/.agent/rules/project_architect.md"
RULES_DIVERGED=false
if [ -f "$RULE_A" ] && [ -f "$RULE_B" ] && ! diff -q "$RULE_A" "$RULE_B" >/dev/null; then
    RULES_DIVERGED=true
    echo -e "  ${GOLD}⚠${NC} .agents/rules/ and .agent/rules/ have DIVERGED — reconcile them."
fi

# ── Check mode ────────────────────────────────────────────────────────────
if [ "$CHECK_ONLY" = true ]; then
    DRIFT=()
    for target in "${TARGETS[@]}"; do
        label="${target#"${ROOT}/"}"
        for name in "${NAMES[@]}"; do
            if [ ! -d "${target}/${name}" ]; then
                DRIFT+=("${label}/${name} (not installed)")
            elif ! diff -rq -x "__pycache__" "${STAGE}/${name}" "${target}/${name}" >/dev/null 2>&1; then
                DRIFT+=("${label}/${name} (differs from source)")
            fi
        done
        if [ -f "${target}/.team-skills" ]; then
            while IFS= read -r old; do
                [ -n "$old" ] || continue
                [ -d "${STAGE}/${old}" ] || DRIFT+=("${label}/${old} (source skill no longer exists)")
            done < "${target}/.team-skills"
        fi
    done

    if [ ${#DRIFT[@]} -eq 0 ] && [ "$RULES_DIVERGED" = false ]; then
        echo -e "  ${GREEN}✓ Generated skills are in sync with ${SOURCE_LABEL} (${#NAMES[@]} skills)${NC}"
        echo ""
        exit 0
    fi
    if [ ${#DRIFT[@]} -gt 0 ]; then
        echo -e "  ${GOLD}⚠ DRIFT DETECTED — generated skills do not match ${SOURCE_LABEL}${NC}"
        for item in "${DRIFT[@]}"; do
            echo "    ${item}"
        done
        echo -e "  Run ${BLUE}${BASH_SOURCE[0]}${NC} to regenerate."
    fi
    echo ""
    exit 1
fi

# ── Write mode ────────────────────────────────────────────────────────────
for target in "${TARGETS[@]}"; do
    mkdir -p "$target"

    # Remove what the previous run generated (and nothing else).
    if [ -f "${target}/.team-skills" ]; then
        while IFS= read -r old; do
            case "$old" in
                ""|*/*|.*) continue ;;
            esac
            rm -rf "${target:?}/${old}"
        done < "${target}/.team-skills"
    fi

    for name in "${NAMES[@]}"; do
        rm -rf "${target:?}/${name}"
        cp -r "${STAGE}/${name}" "${target}/${name}"
    done
    printf '%s\n' "${NAMES[@]}" > "${target}/.team-skills"

    cat > "${target}/README.md" <<EOF
# GENERATED — DO NOT EDIT

The skill directories listed in \`.team-skills\` are a build output of the team's
\`sync-skills.sh\`, and this directory is git-ignored.

The source of truth is \`${SOURCE_LABEL}\`. Editing a generated skill here is a
mistake — the change is destroyed by the next sync.
EOF
done

echo ""
echo -e "  ${GREEN}→ ${#NAMES[@]} skills installed${NC} in:"
for target in "${TARGETS[@]}"; do
    echo -e "      ${BLUE}${target#"${ROOT}/"}/${NC}"
done
echo ""
