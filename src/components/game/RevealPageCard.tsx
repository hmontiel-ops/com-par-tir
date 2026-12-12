"use client";

import type { ReactNode } from "react";
import { BookOpen, MessageSquare, Pencil } from "lucide-react";
import { DrawingViewer } from "@/components/game/DrawingViewer";
import type { NotebookPageRecord } from "@/utils/game/types";

export interface RevealPageCardProps {
  page: NotebookPageRecord;
  stepNumber: number;
  authorName: string;
  animateDrawing: boolean;
}

export function RevealPageCard({
  page,
  stepNumber,
  authorName,
  animateDrawing,
}: RevealPageCardProps): ReactNode {
  const isDrawing = page.page_type === "drawing";
  const isPrompt = page.page_type === "prompt";

  const badgeText = isPrompt
    ? "Palabra original"
    : isDrawing
      ? "Dibujo"
      : "Adivinanza";

  const badgeTone = isDrawing
    ? "bg-indigo-50 text-primary"
    : "bg-orange-50 text-orange-700";

  const Icon = isPrompt ? BookOpen : isDrawing ? Pencil : MessageSquare;

  return (
    <article className="rounded-xl border border-slate-100 bg-surface p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${badgeTone}`}
        >
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {stepNumber}. {badgeText}
          </span>
        </span>
        <span className="text-xs font-semibold text-slate-500">
          Por {authorName}
        </span>
      </div>

      {isDrawing ? (
        <div className="mx-auto mt-4 max-w-md">
          <DrawingViewer
            payload={page.drawing_payload}
            alt={`Dibujo de ${authorName}`}
            animate={animateDrawing}
          />
        </div>
      ) : (
        <p
          className={`mt-4 text-center text-xl font-bold tracking-tight sm:text-2xl ${
            page.is_skipped ? "italic text-slate-500" : "text-slate-900"
          }`}
        >
          {page.is_skipped
            ? "(Turno omitido)"
            : (page.text_content ?? "(Sin respuesta)")}
        </p>
      )}
    </article>
  );
}

