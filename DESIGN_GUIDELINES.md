# Design Guidelines

This document is the law for the visual layer; the `frontend-design-reviewer` enforces exactly what it says. If the code needs a token, a component or a rule that is not here, **add it here first** — a guideline with gaps causes the drift it prohibits. Every class this document mandates must exist in the installed framework or the project's stylesheet.

## 1. Core Principles
- **Modern Minimalist**: Clean layouts with generous whitespace, clear typography hierarchy, and purposeful use of color.
- **Consistency**: Maintain visual harmony across all pages by strictly adhering to this document for any frontend update or new component.
- **Responsive**: All designs must work seamlessly across desktop, tablet, and mobile breakpoints.

## 2. Language & Copy
- **Product language**: Spanish (single language — no i18n wrapper).
- **Capitalization**: Sentence case (e.g., `Crear sala`, `Unirse a la sala`, `¡A dibujar!`, `Siguiente página`).
- **Locale and timezone** for dates, numbers and currency: `es-MX`, `America/Chicago`.
- Stored labels and statuses are data: change how they are displayed, never the stored value.

## 3. Color Palette
Defined in `src/app/globals.css` (`@theme` tokens in Tailwind CSS v4) for **COM-PAR-TIR** — playful, high-contrast party-game energy on a clean Modern Minimalist light sketchbook canvas so players' drawings take center stage:
- **Primary**: `#4F46E5` (`indigo-600`, hover `#4338CA` / `indigo-700`) — Energetic ink-indigo for brand headers, primary CTAs, and active emphasis.
- **Accent**: `#F97316` (`orange-500`, accessible text/hover `#EA580C` / `orange-600`) — Warm, cheerful party coral-orange for round highlights, turn badges, and playful callouts.
- **Background**: `#F8FAFC` (`slate-50`) — Light sketchbook page background.
- **Surface**: `#FFFFFF` (`white`) — Cards, modals, and the drawing canvas surface.
- **Ink / Text**: `#0F172A` (`slate-900`) for primary text; `#475569` (`slate-600`) for secondary copy.
- **Success**: `#22C55E` (`green-500`) — Player ready, submission saved, and positive feedback.
- **Warning**: `#F59E0B` (`amber-500`) — Low round timer and waiting states.
- **Danger**: `#EF4444` (`red-500`) — Destructive actions (clear canvas, leave room, kick player) and error states.
- **Muted**: `#94A3B8` (`slate-400`) — Placeholders and disabled states.

## 4. Typography
- **Heading Font**: Inter (via `next/font/google`, CSS variable attached to `<html>`) — Used for `<h1>` to `<h6>`, section headers, and modal titles.
- **Body Font**: Inter — Used for all general text, prompts, guesses, and labels.
- **Monospace Font**: JetBrains Mono (via `next/font/google`, attached to `<html>`) — Used for 4-letter room codes and countdown timers.
- **Scale**: Use Tailwind's default type scale (`text-sm`, `text-base`, `text-lg`, `text-xl`, `text-2xl`). `text-md` does not exist.
- **Minimum text size**: `text-xs`. Nothing smaller.

**Canonical headings** — every page uses these, and only these:

| Element | Classes |
|---------|---------|
| Page title `<h1>` | `text-2xl font-bold tracking-tight text-slate-900` |
| Section / card title `<h2>` | `text-lg font-semibold text-slate-900` |
| Sub-section `<h3>` | `text-sm font-semibold text-slate-900` |
| Subtitle | `text-sm text-slate-600 mt-1` |

Icons are never placed inside a heading element — they sit beside it in a flex wrapper.

## 5. Spacing, Page Shell & Layout
- **Base Spacing**: Use the standard Tailwind CSS spacing scale. Avoid arbitrary values (`px-[17px]`).
- **The page shell** — mobile-first centered single-column shell for lobby and gameplay (`max-w-lg`), expanding to `max-w-3xl` for the Reveal/Voting gallery on tablets/TVs and `max-w-5xl` for the private `/stats` analytics dashboard:
  ```tsx
  <div className="min-h-dvh bg-background p-4 sm:p-6">
    <div className="mx-auto max-w-lg space-y-6">…</div>
  </div>
  ```
- **Navigation / layout structure**: Compact sticky top bar (`z-10`) showing room code, round progress, and leave/settings trigger; no persistent desktop sidebar.
- **Component Padding**:
  - Cards/Panels: `p-6` internal spacing (`p-4` on compact mobile toolbars).
  - Buttons: `px-4 py-2.5 min-h-11` standard (44px+ touch target); `px-6 py-3` large CTAs.
  - Form Inputs: `px-3 py-2.5 min-h-11` with `mb-4` separation.
  - Container Gaps: `gap-4` or `gap-6` for grid/flex layouts.

## 6. UI Components

**Mandatory primitives.** Recurring UI is consumed from these shared components and never restyled inline. A new primitive gets a line here first.

| Primitive | Component | Notes |
|-----------|-----------|-------|
| Button | `src/components/ui/Button.tsx` | variants below; `min-h-11` touch target |
| Modal | `src/components/ui/Modal.tsx` | portal to `document.body`, overlay, Escape, pinned header/footer |
| Drawer | `src/components/ui/Drawer.tsx` *(planned)* | portal, capped to viewport width |
| Toast | `sonner` *(via `src/components/ui/Toaster.tsx`)* | mounted in `src/app/layout.tsx` |
| Form field / label | `src/components/ui/FormField.tsx` | `min-h-11`, inline accessible error |
| Drawing Canvas | `src/components/game/DrawingCanvas.tsx` | `touch-action: none` on `<canvas>` only; two-finger pinch-to-zoom & pan (`1×..3×`) + `+`/`-`/`Ver todo` controls, brush, flood-fill bucket, shapes, eraser, Undo/Redo + portal Clear modal, plus elderly-friendly `simpleMode` (3 labeled buttons + 5 colors, zoom disabled) |
| Drawing Viewer | `src/components/game/DrawingViewer.tsx` | shared vector-stroke/fill renderer (static in Guess/Voting; `prefers-reduced-motion`-aware stroke animation + replay in Reveal) |
| QR Invite Modal | `src/components/game/QrInviteModal.tsx` | declarative SVG QR via `src/utils/game/qr.ts` inside shared portal `Modal` |
| Room Players & Connection Modal | `src/components/game/RoomPlayersModal.tsx` | shared portal `Modal` listing Realtime Presence status, Lobby kick, mid-round skip/round-adjust, self-rejoin, and disconnected-host failover |
| Instagram Share Modal | `src/components/game/InstagramShareModal.tsx` | shared portal `Modal` handing `1080×1920` Story, `1080×1350` 4:5 Carousel, or `1080px` vertical strip PNGs to OS Web Share / download |
| Stats Dashboard, Login Gate & Honor Roll | `src/components/stats/StatsLoginCard.tsx`, `src/components/stats/StatsDashboardClient.tsx`, `src/components/stats/HonorRollSection.tsx` | passphrase login card (`FormField` + `Button`), declarative SVG daily/hourly/weekday usage charts + sortable/filterable/paginated table, and private Honor Roll review/keep/export/delete gallery |

### Buttons
- **Primary**: `bg-primary text-white rounded-xl` with `hover:bg-indigo-700` transition.
- **Accent**: `bg-accent text-white rounded-xl` with `hover:bg-orange-600` transition.
- **Secondary**: `border border-slate-300 bg-white text-slate-900 rounded-xl` with `hover:bg-slate-50`.
- **Destructive**: `bg-danger text-white rounded-xl` with `hover:opacity-90`.
- **All buttons**: Include `transition-all duration-200` and `min-h-11` on touch screens.

### Cards & Panels
- Soft shadows and rounded corners: `rounded-xl shadow-sm bg-white border border-slate-100`.
- Consistent internal padding: `p-6`.
- Repeated cards reserve fixed slots for optional content, so a grid does not stagger when some items lack a row.

### Tables
- Avoid harsh borders; use `rounded-xl shadow-sm bg-white` on the wrapper.
- Header: `bg-slate-50 text-sm font-medium text-primary`.
- Rows: Subtle borders `border-b border-slate-100` with `hover:bg-slate-50`.
- **Supported widths**: `375 / 390 / 430 / 768 / 1280` (mobile-first party game). At each of them the page never scrolls sideways (`scrollWidth - clientWidth = 0`).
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
- **Icons** come from `lucide-react`, in a neutral or token tone beside labels (`h-4 w-4` / `h-5 w-5`).
- **Emoji**: None in the UI — icons only.

## 9. Animations & Interactions
- **Micro-animations**: `transition-all duration-200 ease-in-out` on all interactive elements.
- **Hover states**: Every clickable element must have a visible hover/focus state.
- **Page transitions**: Subtle fade-in or slide-up animations for content loading. Any custom animation class used here must be defined in the stylesheet.

## 10. Responsive & Touch
- Use Tailwind breakpoint prefixes: `sm:`, `md:`, `lg:`, `xl:`.
- Grid layouts: `grid-cols-1 md:grid-cols-2 lg:grid-cols-3` as baseline.
- Navigation: Collapse to hamburger/drawer on `md:` breakpoint and below.
- **Touch**: controls revealed on hover are always visible on touch devices; pinch-zoom is never disabled globally (`touch-action: none` is applied strictly to the `<canvas>` drawing surface, while the primary `"Enviar dibujo"` bar is pinned via `fixed inset-x-0 bottom-0 z-10` so players never have to scroll past `<canvas>` to submit); tap targets are at least 44px on touch; side panels never exceed the viewport width.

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
