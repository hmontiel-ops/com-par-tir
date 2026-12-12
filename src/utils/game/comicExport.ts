import { DRAWING_CANVAS_SIZE, drawStrokesOnContext } from "./drawing";
import type { NotebookPageRecord, RevealNotebookEntry } from "./types";

const STRIP_WIDTH = 560;
const PADDING = 32;
const CARD_WIDTH = STRIP_WIDTH - PADDING * 2;
const HEADER_HEIGHT = 92;
const FOOTER_HEIGHT = 56;
const CARD_GAP = 20;
const DRAWING_BOX_SIZE = CARD_WIDTH - 32;

/**
 * Splits text cleanly into wrapped lines bounded by `maxCharsPerLine` for
 * deterministic comic-strip layout sizing and Canvas 2D rendering.
 */
export function wrapComicText(text: string, maxCharsPerLine: number = 32): string[] {
  const clean = text.trim();
  if (!clean) return [""];

  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (word.length > maxCharsPerLine) {
      if (current) {
        lines.push(current);
        current = "";
      }
      for (let i = 0; i < word.length; i += maxCharsPerLine) {
        lines.push(word.slice(i, i + maxCharsPerLine));
      }
      continue;
    }

    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }

  if (current) lines.push(current);
  return lines;
}

export function buildComicFilename(roomCode: string, ownerName: string): string {
  const safeCode = roomCode.trim().toLowerCase().replace(/[^a-z0-9]/g, "") || "sala";
  const safeOwner =
    ownerName
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "libreta";

  return `com-par-tir-${safeCode}-${safeOwner}.png`;
}

function getPageLabel(page: NotebookPageRecord): string {
  if (page.page_type === "prompt") return "PALABRA ORIGINAL";
  if (page.page_type === "drawing") return "DIBUJO";
  return "ADIVINANZA";
}

function measurePageCardHeight(page: NotebookPageRecord): number {
  if (page.page_type === "drawing") {
    return 56 + DRAWING_BOX_SIZE + 20;
  }
  const text = page.is_skipped
    ? "(Turno omitido)"
    : (page.text_content ?? "(Sin texto)");
  const lines = wrapComicText(text, 30);
  return 58 + lines.length * 30 + 22;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Renders a complete notebook chain into a vertical PNG Blob on an offscreen
 * Canvas 2D — zero network requests, zero `fetch()` on `blob:` URLs.
 */
export async function renderNotebookComicBlob(
  entry: RevealNotebookEntry,
  roomCode: string,
  playerNameById: ReadonlyMap<string, string>,
): Promise<Blob> {
  const cardHeights = entry.pages.map(measurePageCardHeight);
  const cardsTotal =
    cardHeights.reduce((sum, h) => sum + h, 0) +
    Math.max(0, entry.pages.length - 1) * CARD_GAP;
  const totalHeight = HEADER_HEIGHT + cardsTotal + FOOTER_HEIGHT + PADDING;

  const canvas = document.createElement("canvas");
  canvas.width = STRIP_WIDTH;
  canvas.height = totalHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("No se pudo inicializar el lienzo para exportar la imagen.");
  }

  // Page background (#f8fafc)
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, STRIP_WIDTH, totalHeight);

  // Header band (#4f46e5)
  ctx.fillStyle = "#4f46e5";
  ctx.fillRect(0, 0, STRIP_WIDTH, HEADER_HEIGHT - 12);

  ctx.fillStyle = "#e0e7ff";
  ctx.font = "700 12px Inter, ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(`COM-PAR-TIR  •  SALA ${roomCode.toUpperCase()}`, PADDING, 32);

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 22px Inter, ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(`Libreta de ${entry.ownerName}`, PADDING, 62);

  let y = HEADER_HEIGHT;

  for (let i = 0; i < entry.pages.length; i += 1) {
    const page = entry.pages[i];
    const cardH = cardHeights[i];
    const authorName = playerNameById.get(page.author_player_id) ?? "Jugador";

    // White card with subtle slate border
    drawRoundedRect(ctx, PADDING, y, CARD_WIDTH, cardH, 16);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Label + author meta line
    ctx.fillStyle = page.page_type === "drawing" ? "#4f46e5" : "#ea580c";
    ctx.font = "700 11px Inter, ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(`${i + 1}. ${getPageLabel(page)}`, PADDING + 16, y + 26);

    ctx.fillStyle = "#64748b";
    ctx.font = "600 12px Inter, ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(`Por ${authorName}`, PADDING + 16, y + 44);

    if (page.page_type === "drawing") {
      const boxX = PADDING + 16;
      const boxY = y + 54;
      const payload = page.drawing_payload;

      ctx.save();
      drawRoundedRect(ctx, boxX, boxY, DRAWING_BOX_SIZE, DRAWING_BOX_SIZE, 12);
      ctx.clip();

      if (payload && !payload.skipped && payload.strokes.length > 0) {
        ctx.translate(boxX, boxY);
        drawStrokesOnContext(
          ctx,
          payload.strokes,
          payload.width || DRAWING_CANVAS_SIZE,
          payload.height || DRAWING_CANVAS_SIZE,
          DRAWING_BOX_SIZE,
          DRAWING_BOX_SIZE,
        );
      } else {
        ctx.fillStyle = "#f8fafc";
        ctx.fillRect(boxX, boxY, DRAWING_BOX_SIZE, DRAWING_BOX_SIZE);
        ctx.fillStyle = "#64748b";
        ctx.font = "600 15px Inter, ui-sans-serif, system-ui, sans-serif";
        ctx.fillText("(Sin dibujo)", boxX + 20, boxY + DRAWING_BOX_SIZE / 2);
      }
      ctx.restore();

      drawRoundedRect(ctx, boxX, boxY, DRAWING_BOX_SIZE, DRAWING_BOX_SIZE, 12);
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1;
      ctx.stroke();
    } else {
      const text = page.is_skipped
        ? "(Turno omitido)"
        : (page.text_content ?? "(Sin texto)");
      const lines = wrapComicText(text, 30);
      ctx.fillStyle = page.is_skipped ? "#64748b" : "#0f172a";
      ctx.font = "700 22px Inter, ui-sans-serif, system-ui, sans-serif";

      lines.forEach((line, idx) => {
        ctx.fillText(line, PADDING + 16, y + 76 + idx * 30);
      });
    }

    y += cardH + CARD_GAP;
  }

  ctx.fillStyle = "#64748b";
  ctx.font = "600 12px Inter, ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("Hecho con COM-PAR-TIR", PADDING, totalHeight - 22);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("No se pudo generar la imagen PNG."));
        return;
      }
      resolve(blob);
    }, "image/png");
  });
}

export async function downloadNotebookComic(
  entry: RevealNotebookEntry,
  roomCode: string,
  playerNameById: ReadonlyMap<string, string>,
): Promise<void> {
  const blob = await renderNotebookComicBlob(entry, roomCode, playerNameById);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = buildComicFilename(roomCode, entry.ownerName);
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

