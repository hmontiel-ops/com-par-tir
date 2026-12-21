"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BarChart3, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";

export function StatsLoginCard(): ReactNode {
  const router = useRouter();
  const [accessKey, setAccessKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) return;

    const clean = accessKey.trim();
    if (!clean) {
      setError("Escribe la clave de acceso para continuar.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/stats/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login", key: clean }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setError(payload?.error ?? "No se pudo validar la clave de acceso.");
        return;
      }

      setAccessKey("");
      router.refresh();
    } catch {
      setError("No se pudo conectar con el servidor. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-dvh bg-background p-4 sm:p-6">
      <div className="mx-auto max-w-md py-12">
        <section
          aria-labelledby="stats-acceso-titulo"
          className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm"
        >
          <div className="flex items-center gap-2.5">
            <BarChart3 className="h-6 w-6 shrink-0 text-primary" aria-hidden="true" />
            <h1
              id="stats-acceso-titulo"
              className="text-2xl font-bold tracking-tight text-slate-900"
            >
              Estadísticas de uso
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Ingresa la clave de administrador para consultar la actividad de
            salas, partidas y horarios de COM-PAR-TIR.
          </p>

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6">
            <FormField
              id="stats-access-key"
              type="password"
              label="Clave de acceso"
              placeholder="Ingresa tu clave privada"
              autoComplete="current-password"
              value={accessKey}
              disabled={busy}
              error={error}
              onChange={(e) => {
                setAccessKey(e.target.value);
                if (error) setError(null);
              }}
            />

            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                variant="primary"
                disabled={busy}
                className="flex-1"
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                <span>{busy ? "Verificando..." : "Entrar al panel"}</span>
              </Button>
              {accessKey.length > 0 ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    setAccessKey("");
                    setError(null);
                  }}
                >
                  Limpiar
                </Button>
              ) : null}
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
