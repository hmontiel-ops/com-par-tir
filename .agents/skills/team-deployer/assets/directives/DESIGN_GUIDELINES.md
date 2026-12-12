# Design Guidelines

This document is the law for the visual layer; the `frontend-design-reviewer` enforces exactly what it says. If the code needs a token, a component or a rule that is not here, **add it here first** — a guideline with gaps causes the drift it prohibits. Every class this document mandates must exist in the installed framework or the project's stylesheet.

## 1. Core Principles
- **Modern Minimalist**: Clean layouts with generous whitespace, clear typography hierarchy, and purposeful use of color.
- **Consistency**: Maintain visual harmony across all pages by strictly adhering to this document for any frontend update or new component.
- **Responsive**: All designs must work seamlessly across desktop, tablet, and mobile breakpoints.

## 2. Language & Copy
- **Product language**: `[CONFIRM: e.g., English / Spanish — one language, no i18n wrapper unless stated]`
- **Capitalization**: `[CONFIRM: sentence case / title case — with examples]`
- **Locale and timezone** for dates, numbers and currency: `[CONFIRM]`
- Stored labels and statuses are data: change how they are displayed, never the stored value.

## 3. Color Palette
Defined in your CSS/Tailwind config:
- **Primary**: `#1E293B` (Slate 800) — Used for primary text, headers, and deep backgrounds.
- **Accent**: `#3B82F6` (Blue 500) — Used for primary actions, highlights, active states, and links.
- **Background**: `#F8FAFC` (Slate 50) — Used for page backgrounds and soft contrast areas.
- **Success**: `#22C55E` (Green 500) — Used for success states and positive metrics.
- **Warning**: `#F59E0B` (Amber 500) — Used for cautions and pending states.
- **Danger**: `#EF4444` (Red 500) — Used for destructive actions and error states.
- **Muted**: `#94A3B8` (Slate 400) — Used for secondary text, placeholders, and disabled states.

> **Customize:** Replace these defaults with your brand's actual colors. Update both this document and your Tailwind config or CSS variables to match.

## 4. Typography
- **Heading Font**: Inter (or your brand heading font) — Used for `<h1>` to `<h6>`, section headers, and modal titles.
- **Body Font**: Inter (or your brand body font) — Used for all general text, descriptions, and table data.
- **Monospace Font**: JetBrains Mono (or equivalent) — Used for code, IDs, and technical data. It must actually be loaded.
- **Scale**: Use Tailwind's default type scale (`text-sm`, `text-base`, `text-lg`, `text-xl`, `text-2xl`). `text-md` does not exist.
- **Minimum text size**: `text-xs`. Nothing smaller.

**Canonical headings** — every page uses these, and only these:

| Element | Classes |
|---------|---------|
| Page title `<h1>` | `text-2xl font-bold tracking-tight text-primary` |
| Section / card title `<h2>` | `text-lg font-semibold text-primary` |
| Sub-section `<h3>` | `text-sm font-semibold text-primary` |
| Subtitle | `text-sm text-muted mt-1` |

Icons are never placed inside a heading element — they sit beside it in a flex wrapper.

## 5. Spacing, Page Shell & Layout
- **Base Spacing**: Use the standard Tailwind CSS spacing scale. Avoid arbitrary values (`px-[17px]`).
- **The page shell** — every authenticated page uses exactly this wrapper:
  ```
  <div className="min-h-screen bg-background p-4 sm:p-6 lg:p-8">
    <div className="mx-auto max-w-7xl space-y-6">…</div>
  </div>
  ```
- **Navigation / layout structure**: `[CONFIRM: e.g., fixed sidebar + scrolling content]`
- **Component Padding**:
  - Cards/Panels: `p-6` internal spacing.
  - Buttons: `px-4 py-2` standard; `px-6 py-3` large CTAs.
  - Form Inputs: `px-3 py-2` with `mb-4` separation.
  - Container Gaps: `gap-4` or `gap-6` for grid/flex layouts.

## 6. UI Components

**Mandatory primitives.** Recurring UI is consumed from these shared components and never restyled inline. A new primitive gets a line here first.

| Primitive | Component | Notes |
|-----------|-----------|-------|
| Button | `[CONFIRM: path]` | variants below |
| Modal | `[CONFIRM: path]` | portal, overlay, Escape, pinned footer |
| Drawer | `[CONFIRM: path]` | portal, capped to viewport width |
| Toast | `[CONFIRM: path or library]` | — |
| Form field / label | `[CONFIRM: path]` | — |
| Pager | `[CONFIRM: path]` | — |

### Buttons
- **Primary**: `bg-accent text-white rounded-lg` with `hover:opacity-90` transition.
- **Secondary**: `border border-primary text-primary rounded-lg` with `hover:bg-slate-50`.
- **Destructive**: `bg-danger text-white rounded-lg` with `hover:opacity-90`.
- **All buttons**: Include `transition-all duration-200` for smooth interactive states.

### Cards & Panels
- Soft shadows and rounded corners: `rounded-xl shadow-sm bg-white border border-slate-100`.
- Consistent internal padding: `p-6`.
- Repeated cards reserve fixed slots for optional content, so a grid does not stagger when some items lack a row.

### Tables
- Avoid harsh borders; use `rounded-xl shadow-sm bg-white` on the wrapper.
- Header: `bg-slate-50 text-sm font-medium text-primary`.
- Rows: Subtle borders `border-b border-slate-100` with `hover:bg-slate-50`.
- **Supported widths**: `[CONFIRM: e.g., 1024 / 1280 / 1440 — include the narrowest width where persistent navigation is still visible]`. At each of them the page never scrolls sideways.
- **Column priority**: the identifying column is the only flexible one; secondary columns fold into its meta line before it truncates; optional columns are not rendered below their breakpoint.
- Lists default to sortable columns, a search box and pagination.

### Modals & Drawers
- **Never use native `alert()`, `confirm()`, or `prompt()`.** Always use the shared modal or toast.
- **Every modal and drawer renders through a portal to the document body**, via the shared component. No hand-rolled overlays.
- Backdrop: `fixed inset-0 bg-black/50 backdrop-blur-sm z-40`.
- Modal container: `bg-white rounded-2xl shadow-2xl p-8 max-w-md w-full`, header and footer pinned, body scrolls internally, Escape closes.
- **Modal or drawer?** A modal for a short decision or a single-purpose form; a drawer for editing a record while its list stays in view.
- A container with unsaved input asks before discarding it — on backdrop click, close button and Escape alike.

### Forms
- Required selectors open empty — never on the first option.
- Inputs can be cleared. Submit is disabled while an upload is in flight.
- Destructive actions sit apart from frequent ones, and their confirmation states the consequences.

### Toasts & Notifications
- Use a toast library (e.g., `react-hot-toast`, `sonner`) or the shared toast component — one, not both.
- Keep styling consistent with the design system.
- A failure stays visible until dismissed, says which service failed, and offers a retry.

## 7. Z-Index Ladder
The only values in use — no arbitrary `z-[…]`:

| Layer | Class |
|-------|-------|
| Sticky headers | `z-10` |
| Dropdowns, popovers | `z-30` |
| Overlays / backdrops | `z-40` |
| Modals, drawers | `z-50` |

## 8. Icons & Emoji
- **Icons** come from the project's icon library: `[CONFIRM: e.g., lucide-react]`, in a neutral tone beside labels (`h-4 w-4` / `h-5 w-5`).
- **Emoji**: `[CONFIRM: none in the UI (default) / allowed from this list: …]`

## 9. Animations & Interactions
- **Micro-animations**: `transition-all duration-200 ease-in-out` on all interactive elements.
- **Hover states**: Every clickable element must have a visible hover/focus state.
- **Page transitions**: Subtle fade-in or slide-up animations for content loading. Any custom animation class used here must be defined in the stylesheet.

## 10. Responsive & Touch
- Use Tailwind breakpoint prefixes: `sm:`, `md:`, `lg:`, `xl:`.
- Grid layouts: `grid-cols-1 md:grid-cols-2 lg:grid-cols-3` as baseline.
- Navigation: Collapse to hamburger/drawer on `md:` breakpoint and below.
- **Touch**: controls revealed on hover are always visible on touch devices; pinch-zoom is never disabled; tap targets are at least 44px on touch; side panels never exceed the viewport width.

## 11. Forbidden Patterns

| Pattern | Use instead |
|---------|-------------|
| Native `alert()` / `confirm()` / `prompt()` | Shared modal / toast |
| Hand-rolled modal, drawer or button | The primitive in section 6 |
| Arbitrary values (`text-[#123456]`, `mt-[17px]`, `z-[999]`) | Tokens and the ladders above |
| A class that is not defined anywhere | A defined token, or define it first |
| Full-page reload after a save | Patch local state from the returned row |

## 12. Sanctioned Exceptions
Deliberate departures from the rules above, with the reason — so the reviewer does not flag them and nobody copies them elsewhere.

- *(none yet)*
