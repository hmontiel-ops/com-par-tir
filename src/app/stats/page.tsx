import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { StatsDashboardClient } from "@/components/stats/StatsDashboardClient";
import { StatsLoginCard } from "@/components/stats/StatsLoginCard";
import {
  STATS_SESSION_COOKIE,
  fetchHonorRollEntries,
  fetchUsageStatsSummary,
  getConfiguredStatsAdminKey,
  verifyStatsSessionToken,
} from "@/utils/auth/statsAdmin";

export const metadata: Metadata = {
  title: "Estadísticas de uso • COM-PAR-TIR",
  robots: { index: false, follow: false },
};

interface StatsPageProps {
  searchParams: Promise<{ days?: string }>;
}

const ALLOWED_WINDOWS = new Set([7, 30, 90, 365]);

async function StatsPageContent({
  searchParams,
}: StatsPageProps): Promise<ReactNode> {
  const expectedKey = getConfiguredStatsAdminKey();

  if (!expectedKey) {
    return (
      <main className="min-h-dvh bg-background p-4 sm:p-6">
        <div className="mx-auto max-w-lg py-12">
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-surface p-6 shadow-sm"
          >
            <div className="flex items-start gap-3">
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-danger"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  Panel de estadísticas no configurado
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  Falta definir la variable de entorno{" "}
                  <code className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-900">
                    ADMIN_STATS_KEY
                  </code>{" "}
                  en el servidor para habilitar este panel privado.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    );
  }

  const cookieStore = await cookies();
  const sessionToken = cookieStore.get(STATS_SESSION_COOKIE)?.value;

  if (!verifyStatsSessionToken(sessionToken, expectedKey)) {
    return <StatsLoginCard />;
  }

  const resolvedParams = await searchParams;
  const parsedDays = Number(resolvedParams.days ?? "30");
  const selectedDays = ALLOWED_WINDOWS.has(parsedDays) ? parsedDays : 30;

  const [summaryResult, honorRollResult] = await Promise.all([
    fetchUsageStatsSummary(selectedDays),
    fetchHonorRollEntries(),
  ]);

  if (!summaryResult.ok) {
    return (
      <main className="min-h-dvh bg-background p-4 sm:p-6">
        <div className="mx-auto max-w-lg py-12">
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-surface p-6 shadow-sm"
          >
            <div className="flex items-start gap-3">
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-danger"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  No se pudieron cargar las estadísticas
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  {summaryResult.message}
                </p>
              </div>
            </div>
            <div className="mt-5">
              <Link
                href={`/stats?days=${selectedDays}`}
                prefetch={false}
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white transition-all duration-200 hover:bg-indigo-700"
              >
                Reintentar
              </Link>
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <StatsDashboardClient
      summary={summaryResult.data}
      selectedDays={selectedDays}
      honorRollEntries={honorRollResult.ok ? honorRollResult.data : []}
      honorRollError={honorRollResult.ok ? null : honorRollResult.message}
    />
  );
}

export default function StatsPage({ searchParams }: StatsPageProps): ReactNode {
  return (
    <Suspense
      fallback={
        <main className="min-h-dvh bg-background p-4 sm:p-6">
          <div className="mx-auto max-w-lg py-12">
            <div className="rounded-xl border border-slate-100 bg-surface p-6 text-center text-sm text-slate-600 shadow-sm">
              Cargando estadísticas...
            </div>
          </div>
        </main>
      }
    >
      <StatsPageContent searchParams={searchParams} />
    </Suspense>
  );
}
