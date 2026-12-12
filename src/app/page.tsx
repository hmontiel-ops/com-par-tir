import type { ReactNode } from "react";
import { BookOpen, Pencil, Sparkles, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";

const STEPS = [
  {
    icon: BookOpen,
    title: "Escribe o elige una palabra",
    description:
      "Cada jugador empieza su libreta con una palabra secreta o una sugerencia al azar.",
  },
  {
    icon: Pencil,
    title: "Dibuja y pásala a tu derecha",
    description:
      "Solo ves la página anterior: si recibes texto, dibújalo; si recibes un dibujo, adivina qué es.",
  },
  {
    icon: Sparkles,
    title: "Descubran el resultado juntos",
    description:
      "Al volver cada libreta a su dueño, recorran página por página cómo se distorsionó la historia.",
  },
] as const;

export default function HomePage(): ReactNode {
  return (
    <main className="min-h-dvh bg-background p-4 sm:p-6">
      <div className="mx-auto max-w-lg space-y-6 py-6">
        <header className="space-y-2 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-100 bg-surface px-3 py-1 text-xs font-semibold uppercase tracking-widest text-primary shadow-xs">
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>3 a 12 jugadores</span>
          </div>
          <div className="flex items-center justify-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              COM-PAR-TIR
            </h1>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">
            El juego de libretas en cadena para dibujar, adivinar y reír en
            grupo desde el celular.
          </p>
        </header>

        <section
          aria-labelledby="como-jugar"
          className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm"
        >
          <h2
            id="como-jugar"
            className="text-lg font-semibold text-slate-900"
          >
            Cómo funciona
          </h2>
          <ol className="mt-4 space-y-4">
            {STEPS.map((step, index) => {
              const Icon = step.icon;
              return (
                <li key={step.title} className="flex items-start gap-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-primary">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {index + 1}. {step.title}
                    </h3>
                    <p className="mt-1 text-sm leading-relaxed text-slate-600">
                      {step.description}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>

        <section
          aria-labelledby="estado-salas"
          className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm"
        >
          <div className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 rounded-full bg-accent"
              aria-hidden="true"
            />
            <h2
              id="estado-salas"
              className="text-lg font-semibold text-slate-900"
            >
              Salas de juego
            </h2>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Base lista. Conecta tu proyecto de Supabase para habilitar la
            creación y unión a salas en tiempo real en la siguiente fase.
          </p>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Button variant="primary" size="lg" disabled>
              Crear sala
            </Button>
            <Button variant="secondary" size="lg" disabled>
              Unirse con código
            </Button>
          </div>
        </section>
      </div>
    </main>
  );
}
