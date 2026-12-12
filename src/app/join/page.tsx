import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { JoinRoomClient } from "@/components/game/JoinRoomClient";

export default function JoinPage(): ReactNode {
  return (
    <main className="min-h-dvh bg-background p-4 sm:p-6">
      <div className="mx-auto max-w-lg space-y-6 py-4">
        <div>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-600 transition-colors duration-200 hover:text-primary"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Volver a COM-PAR-TIR</span>
          </Link>
        </div>

        <header className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Unirse a una sala
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Elige tu apodo para entrar directamente a la partida.
          </p>
        </header>

        <Suspense
          fallback={
            <div className="rounded-xl border border-slate-100 bg-surface p-6 text-sm text-slate-600 shadow-sm">
              Cargando formulario...
            </div>
          }
        >
          <JoinRoomClient />
        </Suspense>
      </div>
    </main>
  );
}

