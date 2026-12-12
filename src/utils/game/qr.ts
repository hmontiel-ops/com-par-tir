import QRCode from "qrcode";

export interface QrMatrix {
  size: number;
  modules: readonly boolean[];
}

export function buildRoomInviteUrl(origin: string, code: string): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const cleanCode = encodeURIComponent(code.trim().toUpperCase());
  return `${cleanOrigin}/join?code=${cleanCode}`;
}

/**
 * Generates a pure boolean QR matrix so callers render declarative React SVG
 * elements without `dangerouslySetInnerHTML` or external image requests.
 */
export function generateQrMatrix(value: string): QrMatrix {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error("El valor del código QR no puede estar vacío.");
  }

  const qr = QRCode.create(trimmed, { errorCorrectionLevel: "M" });
  const size = qr.modules.size;
  const modules: boolean[] = new Array(size * size);

  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      modules[row * size + col] = Boolean(qr.modules.get(row, col));
    }
  }

  return { size, modules };
}
