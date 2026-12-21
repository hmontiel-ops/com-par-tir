import { DRAWING_CANVAS_SIZE, drawStrokesOnContext } from "./drawing";
import type { NotebookPageRecord, RevealNotebookEntry } from "./types";

export const COMIC_STRIP_WIDTH = 1080;
const PADDING = 56;
const CARD_WIDTH = COMIC_STRIP_WIDTH - PADDING * 2;
const HEADER_HEIGHT = 188;
const FOOTER_HEIGHT = 96;
const CARD_GAP = 32;
const DRAWING_BOX_SIZE = CARD_WIDTH - 64;

export const SINGLE_DRAWING_WIDTH = 1080;
export const SINGLE_DRAWING_HEIGHT = 1240;

export const IG_STORY_WIDTH = 1080;
export const IG_STORY_HEIGHT = 1920;
export const IG_FEED_WIDTH = 1080;
export const IG_FEED_HEIGHT = 1350;

export type InstagramShareFormat = "story" | "feed";

export type InstagramShareResult =
  | { outcome: "shared"; count: number }
  | { outcome: "downloaded"; count: number }
  | { outcome: "cancelled" };

export interface SingleDrawingExportOptions {
  page: NotebookPageRecord;
  stepNumber: number;
  authorName: string;
  ownerName: string;
  roomCode: string;
  promptContext?: string | null;
}

/**
 * Splits text cleanly into wrapped lines bounded by `maxCharsPerLine` for
 * deterministic comic-strip and Instagram layout sizing on Canvas 2D.
 */
export function wrapComicText(
  text: string,
  maxCharsPerLine: number = 32,
): string[] {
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

function sanitizeSlug(input: string, fallback: string): string {
  return (
    input
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || fallback
  );
}

export function buildComicFilename(
  roomCode: string,
  ownerName: string,
  suffix?: string,
): string {
  const safeCode =
    roomCode.trim().toLowerCase().replace(/[^a-z0-9]/g, "") || "sala";
  const safeOwner = sanitizeSlug(ownerName, "libreta");
  const extra = suffix ? `-${suffix}` : "";
  return `com-par-tir-${safeCode}-${safeOwner}${extra}.png`;
}

function getPageLabel(page: NotebookPageRecord): string {
  if (page.page_type === "prompt") return "PALABRA ORIGINAL";
  if (page.page_type === "drawing") return "DIBUJO";
  return "ADIVINANZA";
}

function measurePageCardHeight(page: NotebookPageRecord): number {
  if (page.page_type === "drawing") {
    return 108 + DRAWING_BOX_SIZE + 36;
  }
  const text = page.is_skipped
    ? "(Turno omitido)"
    : (page.text_content ?? "(Sin texto)");
  const lines = wrapComicText(text, 30);
  return 112 + lines.length * 52 + 40;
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

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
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

function renderDrawingIntoBox(
  ctx: CanvasRenderingContext2D,
  page: NotebookPageRecord | undefined,
  boxX: number,
  boxY: number,
  boxSize: number,
): void {
  const payload = page?.drawing_payload;

  ctx.save();
  drawRoundedRect(ctx, boxX, boxY, boxSize, boxSize, 20);
  ctx.clip();

  if (payload && !payload.skipped && payload.strokes.length > 0) {
    ctx.translate(boxX, boxY);
    drawStrokesOnContext(
      ctx,
      payload.strokes,
      payload.width || DRAWING_CANVAS_SIZE,
      payload.height || DRAWING_CANVAS_SIZE,
      boxSize,
      boxSize,
    );
  } else {
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(boxX, boxY, boxSize, boxSize);
    ctx.fillStyle = "#64748b";
    ctx.font = "600 24px Inter, ui-sans-serif, system-ui, sans-serif";
    ctx.fillText("(Sin dibujo)", boxX + 36, boxY + boxSize / 2);
  }
  ctx.restore();

  drawRoundedRect(ctx, boxX, boxY, boxSize, boxSize, 20);
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 2;
  ctx.stroke();
}

/**
 * Renders a complete notebook chain into a HiDPI `1080px`-wide vertical PNG
 * Blob on an offscreen Canvas 2D — zero network requests, zero `fetch()` on
 * `blob:` URLs.
 */
export async function renderNotebookComicBlob(
  entry: RevealNotebookEntry,
  roomCode: string,
  playerNameById: ReadonlyMap<string, string>,
  isWinner: boolean = false,
): Promise<Blob> {
  const cardHeights = entry.pages.map(measurePageCardHeight);
  const cardsTotal =
    cardHeights.reduce((sum, h) => sum + h, 0) +
    Math.max(0, entry.pages.length - 1) * CARD_GAP;
  const totalHeight = HEADER_HEIGHT + cardsTotal + FOOTER_HEIGHT + PADDING;

  const canvas = document.createElement("canvas");
  canvas.width = COMIC_STRIP_WIDTH;
  canvas.height = totalHeight;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error(
      "No se pudo inicializar el lienzo para exportar la libreta.",
    );
  }

  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, COMIC_STRIP_WIDTH, totalHeight);

  ctx.fillStyle = "#4f46e5";
  ctx.fillRect(0, 0, COMIC_STRIP_WIDTH, HEADER_HEIGHT - 24);

  ctx.fillStyle = "#e0e7ff";
  ctx.font = "700 22px Inter, ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(
    `COM-PAR-TIR  •  SALA ${roomCode.toUpperCase()}${isWinner ? "  •  LIBRETA GANADORA" : ""}`,
    PADDING,
    58,
  );

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 44px Inter, ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(`Libreta de ${entry.ownerName}`, PADDING, 118);

  let y = HEADER_HEIGHT;

  for (let i = 0; i < entry.pages.length; i += 1) {
    const page = entry.pages[i];
    const cardH = cardHeights[i];
    const authorName = playerNameById.get(page.author_player_id) ?? "Jugador";

    drawRoundedRect(ctx, PADDING, y, CARD_WIDTH, cardH, 24);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = page.page_type === "drawing" ? "#4f46e5" : "#ea580c";
    ctx.font = "700 20px Inter, ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(`${i + 1}. ${getPageLabel(page)}`, PADDING + 32, y + 44);

    ctx.fillStyle = "#64748b";
    ctx.font = "600 22px Inter, ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(`Por ${authorName}`, PADDING + 32, y + 78);

    if (page.page_type === "drawing") {
      renderDrawingIntoBox(ctx, page, PADDING + 32, y + 104, DRAWING_BOX_SIZE);
    } else {
      const text = page.is_skipped
        ? "(Turno omitido)"
        : (page.text_content ?? "(Sin texto)");
      const lines = wrapComicText(text, 30);
      ctx.fillStyle = page.is_skipped ? "#64748b" : "#0f172a";
      ctx.font = "700 40px Inter, ui-sans-serif, system-ui, sans-serif";

      lines.forEach((line, idx) => {
        ctx.fillText(line, PADDING + 32, y + 144 + idx * 52);
      });
    }

    y += cardH + CARD_GAP;
  }

  ctx.fillStyle = "#64748b";
  ctx.font = "600 22px Inter, ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("Hecho con COM-PAR-TIR", PADDING, totalHeight - 38);

  return canvasToPngBlob(canvas);
}

/**
 * Renders an individual drawing page into an uncropped `1080x1240` PNG card
 * preserving author credit, notebook owner, and preceding prompt/guess context.
 */
export async function renderSingleDrawingBlob(
  options: SingleDrawingExportOptions,
): Promise<Blob> {
  const { page, stepNumber, authorName, ownerName, roomCode, promptContext } =
    options;

  const canvas = document.createElement("canvas");
  canvas.width = SINGLE_DRAWING_WIDTH;
  canvas.height = SINGLE_DRAWING_HEIGHT;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error(
      "No se pudo inicializar el lienzo para exportar el dibujo.",
    );
  }

  const pad = 56;
  const boxSize = 900;
  const cardW = SINGLE_DRAWING_WIDTH - pad * 2;

  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, SINGLE_DRAWING_WIDTH, SINGLE_DRAWING_HEIGHT);

  ctx.fillStyle = "#4f46e5";
  ctx.fillRect(0, 0, SINGLE_DRAWING_WIDTH, 168);

  ctx.fillStyle = "#e0e7ff";
  ctx.font = "700 20px Inter, ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(
    `COM-PAR-TIR  •  SALA ${roomCode.toUpperCase()}  •  LIBRETA DE ${ownerName.toUpperCase()}`,
    pad,
    58,
  );

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 40px Inter, ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(`Dibujo por ${authorName}`, pad, 120);

  drawRoundedRect(ctx, pad, 196, cardW, 968, 28);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 2;
  ctx.stroke();

  const cleanContext = promptContext?.trim();
  if (cleanContext) {
    const contextLine = wrapComicText(`«${cleanContext}»`, 42)[0] ?? "";
    ctx.fillStyle = "#ea580c";
    ctx.font = "700 22px Inter, ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(`PASO ${stepNumber}  •  ${contextLine}`, pad + 34, 240);
  } else {
    ctx.fillStyle = "#4f46e5";
    ctx.font = "700 22px Inter, ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(`PASO ${stepNumber}  •  DIBUJO`, pad + 34, 240);
  }

  renderDrawingIntoBox(
    ctx,
    page,
    (SINGLE_DRAWING_WIDTH - boxSize) / 2,
    254,
    boxSize,
  );

  ctx.fillStyle = "#64748b";
  ctx.font = "600 20px Inter, ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("Hecho con COM-PAR-TIR", pad, SINGLE_DRAWING_HEIGHT - 30);

  return canvasToPngBlob(canvas);
}

/**
 * Builds an Instagram Story card (`1080x1920`, 9:16) highlighting how the
 * notebook started, the featured drawing, and how it ended — zero cropping.
 */
export async function renderInstagramStoryBlob(
  entry: RevealNotebookEntry,
  roomCode: string,
  playerNameById: ReadonlyMap<string, string>,
  isWinner: boolean = false,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = IG_STORY_WIDTH;
  canvas.height = IG_STORY_HEIGHT;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("No se pudo crear el lienzo para historia de Instagram.");
  }

  const pad = 64;
  const cardW = IG_STORY_WIDTH - pad * 2;

  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, IG_STORY_WIDTH, IG_STORY_HEIGHT);

  ctx.fillStyle = "#4f46e5";
  ctx.fillRect(0, 0, IG_STORY_WIDTH, 224);

  ctx.fillStyle = "#e0e7ff";
  ctx.font = "700 22px Inter, ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(`COM-PAR-TIR  •  SALA ${roomCode.toUpperCase()}`, pad, 76);

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 46px Inter, ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(`Libreta de ${entry.ownerName}`, pad, 142);

  if (isWinner) {
    drawRoundedRect(ctx, pad, 162, 310, 42, 21);
    ctx.fillStyle = "#f97316";
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 20px Inter, ui-sans-serif, system-ui, sans-serif";
    ctx.fillText("LIBRETA GANADORA", pad + 24, 190);
  }

  const firstPage = entry.pages[0];
  const featuredDrawing =
    entry.pages.find(
      (p) =>
        p.page_type === "drawing" &&
        !p.is_skipped &&
        (p.drawing_payload?.strokes.length ?? 0) > 0,
    ) ?? entry.pages.find((p) => p.page_type === "drawing");
  const lastTextPage = [...entry.pages]
    .reverse()
    .find(
      (p, idx) =>
        p.page_type !== "drawing" &&
        (idx < entry.pages.length - 1 || p !== firstPage),
    );

  drawRoundedRect(ctx, pad, 258, cardW, 204, 28);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#ea580c";
  ctx.font = "700 20px Inter, ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("ASÍ EMPEZÓ", pad + 32, 306);

  const startText = firstPage?.is_skipped
    ? "(Turno omitido)"
    : (firstPage?.text_content ?? "—");
  wrapComicText(startText, 28)
    .slice(0, 2)
    .forEach((line, idx) => {
      ctx.fillStyle = "#0f172a";
      ctx.font = "700 38px Inter, ui-sans-serif, system-ui, sans-serif";
      ctx.fillText(line, pad + 32, 366 + idx * 46);
    });

  const drawCardY = 492;
  const drawBoxSize = 824;
  drawRoundedRect(ctx, pad, drawCardY, cardW, 956, 28);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 2;
  ctx.stroke();

  const drawAuthor = featuredDrawing
    ? (playerNameById.get(featuredDrawing.author_player_id) ?? "Jugador")
    : "Jugador";
  ctx.fillStyle = "#4f46e5";
  ctx.font = "700 20px Inter, ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(
    `EL DIBUJO  •  POR ${drawAuthor.toUpperCase()}`,
    pad + 32,
    drawCardY + 48,
  );

  renderDrawingIntoBox(
    ctx,
    featuredDrawing,
    (IG_STORY_WIDTH - drawBoxSize) / 2,
    drawCardY + 76,
    drawBoxSize,
  );

  const endCardY = 1480;
  drawRoundedRect(ctx, pad, endCardY, cardW, 240, 28);
  ctx.fillStyle = "#fff7ed";
  ctx.fill();
  ctx.strokeStyle = "#fed7aa";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const endAuthor = lastTextPage
    ? (playerNameById.get(lastTextPage.author_player_id) ?? "Jugador")
    : entry.ownerName;
  ctx.fillStyle = "#ea580c";
  ctx.font = "700 20px Inter, ui-sans-serif, system-ui, sans-serif";
  ctx.fillText(
    `ASÍ TERMINÓ  •  POR ${endAuthor.toUpperCase()}`,
    pad + 32,
    endCardY + 48,
  );

  const endText =
    lastTextPage && lastTextPage !== firstPage
      ? (lastTextPage.text_content ?? "(Terminó en dibujo)")
      : "(Terminó con el dibujo de arriba)";
  wrapComicText(endText, 27)
    .slice(0, 3)
    .forEach((line, idx) => {
      ctx.fillStyle = "#4f46e5";
      ctx.font = "700 38px Inter, ui-sans-serif, system-ui, sans-serif";
      ctx.fillText(line, pad + 32, endCardY + 108 + idx * 46);
    });

  ctx.fillStyle = "#64748b";
  ctx.font = "600 22px Inter, ui-sans-serif, system-ui, sans-serif";
  ctx.fillText("Jugado en COM-PAR-TIR", pad, 1848);

  return canvasToPngBlob(canvas);
}

export interface CarouselSlideGroup {
  textPage?: NotebookPageRecord;
  drawingPage?: NotebookPageRecord;
}

export function pairPagesForInstagramCarousel(
  pages: readonly NotebookPageRecord[],
): CarouselSlideGroup[] {
  const groups: CarouselSlideGroup[] = [];
  let i = 0;

  while (i < pages.length) {
    const current = pages[i];
    const next = pages[i + 1];
    if (current.page_type !== "drawing" && next?.page_type === "drawing") {
      groups.push({ textPage: current, drawingPage: next });
      i += 2;
    } else if (current.page_type === "drawing") {
      groups.push({ drawingPage: current });
      i += 1;
    } else {
      groups.push({ textPage: current });
      i += 1;
    }
  }

  return groups.slice(0, 10);
}

/**
 * Renders 4:5 portrait Instagram Feed Carousel slides (`1080x1350`) so every
 * step of a notebook posts cleanly to Instagram Feed without aspect cropping.
 */
export async function renderInstagramCarouselBlobs(
  entry: RevealNotebookEntry,
  roomCode: string,
  playerNameById: ReadonlyMap<string, string>,
  isWinner: boolean = false,
): Promise<Blob[]> {
  const groups = pairPagesForInstagramCarousel(entry.pages);
  if (groups.length === 0) {
    return [
      await renderInstagramStoryBlob(entry, roomCode, playerNameById, isWinner),
    ];
  }

  const blobs: Blob[] = [];
  const pad = 56;
  const cardW = IG_FEED_WIDTH - pad * 2;
  const firstPrompt = entry.pages[0]?.text_content ?? "—";

  for (let idx = 0; idx < groups.length; idx += 1) {
    const group = groups[idx];
    const canvas = document.createElement("canvas");
    canvas.width = IG_FEED_WIDTH;
    canvas.height = IG_FEED_HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error(
        "No se pudo crear el lienzo para publicación de Instagram.",
      );
    }

    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(0, 0, IG_FEED_WIDTH, IG_FEED_HEIGHT);

    ctx.fillStyle = "#4f46e5";
    ctx.fillRect(0, 0, IG_FEED_WIDTH, 162);

    ctx.fillStyle = "#e0e7ff";
    ctx.font = "700 20px Inter, ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(
      `COM-PAR-TIR • SALA ${roomCode.toUpperCase()}${isWinner ? " • GANADORA" : ""}`,
      pad,
      58,
    );

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 38px Inter, ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(`Libreta de ${entry.ownerName}`, pad, 118);

    ctx.fillStyle = "#e0e7ff";
    ctx.font = "700 22px Inter, ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(
      `${idx + 1} / ${groups.length}`,
      IG_FEED_WIDTH - pad - 76,
      116,
    );

    if (group.textPage && group.drawingPage) {
      const tAuthor =
        playerNameById.get(group.textPage.author_player_id) ?? "Jugador";
      drawRoundedRect(ctx, pad, 188, cardW, 196, 24);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#ea580c";
      ctx.font = "700 18px Inter, ui-sans-serif, system-ui, sans-serif";
      ctx.fillText(
        `${getPageLabel(group.textPage)}  •  POR ${tAuthor.toUpperCase()}`,
        pad + 28,
        232,
      );

      const textVal = group.textPage.is_skipped
        ? "(Turno omitido)"
        : (group.textPage.text_content ?? "—");
      wrapComicText(textVal, 30)
        .slice(0, 2)
        .forEach((line, lIdx) => {
          ctx.fillStyle = "#0f172a";
          ctx.font = "700 34px Inter, ui-sans-serif, system-ui, sans-serif";
          ctx.fillText(line, pad + 28, 286 + lIdx * 42);
        });

      const dAuthor =
        playerNameById.get(group.drawingPage.author_player_id) ?? "Jugador";
      drawRoundedRect(ctx, pad, 408, cardW, 856, 24);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#4f46e5";
      ctx.font = "700 18px Inter, ui-sans-serif, system-ui, sans-serif";
      ctx.fillText(
        `DIBUJO  •  POR ${dAuthor.toUpperCase()}`,
        pad + 28,
        452,
      );

      renderDrawingIntoBox(
        ctx,
        group.drawingPage,
        (IG_FEED_WIDTH - 760) / 2,
        476,
        760,
      );
    } else if (group.textPage) {
      const gAuthor =
        playerNameById.get(group.textPage.author_player_id) ?? "Jugador";

      drawRoundedRect(ctx, pad, 220, cardW, 430, 28);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#64748b";
      ctx.font = "700 22px Inter, ui-sans-serif, system-ui, sans-serif";
      ctx.fillText("ASÍ EMPEZÓ LA LIBRETA", pad + 36, 286);

      wrapComicText(firstPrompt, 24)
        .slice(0, 3)
        .forEach((line, lIdx) => {
          ctx.fillStyle = "#0f172a";
          ctx.font = "700 44px Inter, ui-sans-serif, system-ui, sans-serif";
          ctx.fillText(line, pad + 36, 364 + lIdx * 56);
        });

      drawRoundedRect(ctx, pad, 690, cardW, 480, 28);
      ctx.fillStyle = "#fff7ed";
      ctx.fill();
      ctx.strokeStyle = "#fed7aa";
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = "#ea580c";
      ctx.font = "700 22px Inter, ui-sans-serif, system-ui, sans-serif";
      ctx.fillText(
        `ASÍ TERMINÓ  •  POR ${gAuthor.toUpperCase()}`,
        pad + 36,
        758,
      );

      const finalGuess = group.textPage.is_skipped
        ? "(Turno omitido)"
        : (group.textPage.text_content ?? "—");
      wrapComicText(finalGuess, 24)
        .slice(0, 4)
        .forEach((line, lIdx) => {
          ctx.fillStyle = "#4f46e5";
          ctx.font = "700 44px Inter, ui-sans-serif, system-ui, sans-serif";
          ctx.fillText(line, pad + 36, 838 + lIdx * 56);
        });
    } else if (group.drawingPage) {
      const dAuthor =
        playerNameById.get(group.drawingPage.author_player_id) ?? "Jugador";
      drawRoundedRect(ctx, pad, 200, cardW, 1040, 28);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#4f46e5";
      ctx.font = "700 22px Inter, ui-sans-serif, system-ui, sans-serif";
      ctx.fillText(`DIBUJO  •  POR ${dAuthor.toUpperCase()}`, pad + 32, 256);

      renderDrawingIntoBox(
        ctx,
        group.drawingPage,
        (IG_FEED_WIDTH - 900) / 2,
        292,
        900,
      );
    }

    ctx.fillStyle = "#64748b";
    ctx.font = "600 20px Inter, ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(
      idx + 1 < groups.length
        ? "Desliza para ver el siguiente paso →"
        : "Hecho con COM-PAR-TIR",
      pad,
      1312,
    );

    blobs.push(await canvasToPngBlob(canvas));
  }

  return blobs;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function downloadNotebookComic(
  entry: RevealNotebookEntry,
  roomCode: string,
  playerNameById: ReadonlyMap<string, string>,
  isWinner: boolean = false,
): Promise<void> {
  const blob = await renderNotebookComicBlob(
    entry,
    roomCode,
    playerNameById,
    isWinner,
  );
  triggerBlobDownload(
    blob,
    buildComicFilename(roomCode, entry.ownerName, "libreta"),
  );
}

export async function downloadSingleDrawing(
  options: SingleDrawingExportOptions,
): Promise<void> {
  const blob = await renderSingleDrawingBlob(options);
  triggerBlobDownload(
    blob,
    buildComicFilename(
      options.roomCode,
      options.authorName,
      `dibujo-paso-${options.stepNumber}`,
    ),
  );
}

/**
 * Hands off Instagram-formatted PNG file(s) (`1080x1920` Story or `1080x1350`
 * Feed Carousel) directly to the mobile OS share sheet so the phone's
 * logged-in Instagram app opens ready to post — falling back to PNG downloads
 * on desktop browsers that do not support `navigator.canShare({ files })`.
 */
export async function shareNotebookToInstagram(
  format: InstagramShareFormat,
  entry: RevealNotebookEntry,
  roomCode: string,
  playerNameById: ReadonlyMap<string, string>,
  isWinner: boolean = false,
): Promise<InstagramShareResult> {
  const blobs =
    format === "story"
      ? [
          await renderInstagramStoryBlob(
            entry,
            roomCode,
            playerNameById,
            isWinner,
          ),
        ]
      : await renderInstagramCarouselBlobs(
          entry,
          roomCode,
          playerNameById,
          isWinner,
        );

  const files = blobs.map(
    (blob, idx) =>
      new File(
        [blob],
        buildComicFilename(
          roomCode,
          entry.ownerName,
          format === "story" ? "ig-historia" : `ig-post-${idx + 1}`,
        ),
        { type: "image/png" },
      ),
  );

  const nav = typeof navigator !== "undefined" ? navigator : undefined;
  const canShareFiles =
    typeof nav?.share === "function" &&
    typeof nav?.canShare === "function" &&
    nav.canShare({ files });

  if (canShareFiles && nav) {
    try {
      await nav.share({
        files,
        title: `COM-PAR-TIR • Libreta de ${entry.ownerName}`,
      });
      return { outcome: "shared", count: files.length };
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return { outcome: "cancelled" };
      }
      if (error instanceof Error && error.name === "AbortError") {
        return { outcome: "cancelled" };
      }
    }
  }

  files.forEach((file) => {
    triggerBlobDownload(file, file.name);
  });
  return { outcome: "downloaded", count: files.length };
}
