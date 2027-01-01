"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDownUp,
  BarChart3,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Gamepad2,
  Layers,
  LogOut,
  RefreshCw,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { HonorRollSection } from "@/components/stats/HonorRollSection";
import { Button } from "@/components/ui/Button";
import type {
  HonorRollEntry,
  PromptCategory,
  RoundMode,
  UsageRecentMatch,
  UsageStatsSummary,
} from "@/utils/game/types";

export interface StatsDashboardClientProps {
  summary: UsageStatsSummary;
  selectedDays: number;
  honorRollEntries: readonly HonorRollEntry[];
  honorRollError: string | null;
}

const WINDOW_OPTIONS: readonly number[] = [7, 30, 90, 365];
const PAGE_SIZE = 8;

const WEEKDAY_LABELS: Readonly<Record<number, string>> = {
  1: "Lun",
  2: "Mar",
  3: "Mié",
  4: "Jue",
  5: "Vie",
  6: "Sáb",
  7: "Dom",
};

const ROUND_MODE_LABELS: Readonly<Record<RoundMode, string>> = {
  full: "Vuelta completa",
  fast: "Partida rápida",
};

const CATEGORY_LABELS: Readonly<Record<PromptCategory, string>> = {
  all: "Todo vale",
  mexico: "Comida y México",
  pop: "Cultura pop",
  absurd: "Situaciones absurdas",
};

const EXPORT_FORMAT_LABELS: Readonly<Record<string, string>> = {
  strip: "Libreta completa",
  drawing: "Dibujo individual",
  ig_story: "Historia IG",
  ig_feed: "Carrusel IG",
};

type SortColumn = "started_at" | "player_count" | "total_rounds";

function formatNumber(n: number): string {
  return new Intl.NumberFormat("es-MX").format(n);
}

function formatDateTimeChicago(iso: string): string {
  return new Intl.DateTimeFormat("es-MX", {
    timeZone: "America/Chicago",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

function formatShortDay(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return ymd;
  const utcNoon = new Date(Date.UTC(y, m - 1, d, 18, 0, 0));
  return new Intl.DateTimeFormat("es-MX", {
    timeZone: "America/Chicago",
    day: "2-digit",
    month: "short",
  }).format(utcNoon);
}

function formatHourLabel(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

export function StatsDashboardClient({
  summary,
  selectedDays,
  honorRollEntries,
  honorRollError,
}: StatsDashboardClientProps): ReactNode {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortColumn, setSortColumn] = useState<SortColumn>("started_at");
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(0);

  async function handleLogout(): Promise<void> {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/stats/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
      router.refresh();
    } catch {
      toast.error("No se pudo cerrar la sesión.");
      setLoggingOut(false);
    }
  }

  function handleRefresh(): void {
    setRefreshing(true);
    router.refresh();
    window.setTimeout(() => setRefreshing(false), 600);
  }

  function handleToggleSort(col: SortColumn): void {
    if (sortColumn === col) {
      setSortAsc((prev) => !prev);
    } else {
      setSortColumn(col);
      setSortAsc(false);
    }
    setPage(0);
  }

  const peakHour = useMemo(() => {
    let bestHour = 0;
    let bestActivity = 0;
    for (const h of summary.hourly_distribution) {
      const score = h.matches_started * 3 + h.rooms_created * 2 + h.turns_submitted;
      if (score > bestActivity) {
        bestActivity = score;
        bestHour = h.hour;
      }
    }
    return bestActivity > 0 ? bestHour : null;
  }, [summary.hourly_distribution]);

  const peakWeekday = useMemo(() => {
    let bestDow = 1;
    let bestActivity = 0;
    for (const d of summary.weekday_distribution) {
      const score = d.matches_started * 2 + d.rooms_created + d.players_joined;
      if (score > bestActivity) {
        bestActivity = score;
        bestDow = d.isodow;
      }
    }
    return bestActivity > 0 ? (WEEKDAY_LABELS[bestDow] ?? null) : null;
  }, [summary.weekday_distribution]);

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = summary.recent_matches.filter((m: UsageRecentMatch) => {
      if (!q) return true;
      const modeText = (ROUND_MODE_LABELS[m.round_mode] ?? m.round_mode).toLowerCase();
      const catText = (CATEGORY_LABELS[m.prompt_category] ?? m.prompt_category).toLowerCase();
      const statusText = m.completed ? "completada" : "en curso";
      const dateText = formatDateTimeChicago(m.started_at).toLowerCase();
      return (
        modeText.includes(q) ||
        catText.includes(q) ||
        statusText.includes(q) ||
        dateText.includes(q)
      );
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortColumn === "started_at") {
        cmp = a.started_at.localeCompare(b.started_at);
      } else if (sortColumn === "player_count") {
        cmp = a.player_count - b.player_count;
      } else {
        cmp = a.total_rounds - b.total_rounds;
      }
      if (cmp === 0) {
        cmp = a.id.localeCompare(b.id);
      }
      return sortAsc ? cmp : -cmp;
    });

    return list;
  }, [summary.recent_matches, searchQuery, sortColumn, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filteredMatches.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const visibleMatches = filteredMatches.slice(
    safePage * PAGE_SIZE,
    (safePage + 1) * PAGE_SIZE,
  );

  const win = summary.window;
  const all = summary.all_time;
  const exportsWindow = win.notebooks_exported + win.drawings_exported;
  const exportsAll = all.notebooks_exported + all.drawings_exported;
  const completionRate =
    win.matches_started > 0
      ? Math.round((win.matches_finished / win.matches_started) * 100)
      : 0;

  const maxDaily = Math.max(
    1,
    ...summary.daily_series.map((d) =>
      Math.max(d.rooms_created, d.matches_started),
    ),
  );
  const maxHourly = Math.max(
    1,
    ...summary.hourly_distribution.map((h) =>
      Math.max(h.turns_submitted, h.matches_started, h.rooms_created),
    ),
  );
  const maxWeekday = Math.max(
    1,
    ...summary.weekday_distribution.map((w) =>
      Math.max(w.players_joined, w.matches_started, w.rooms_created),
    ),
  );

  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-surface/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="h-5 w-5 text-primary" aria-hidden="true" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
                COM-PAR-TIR • Uso en vivo
              </p>
              <p className="text-xs text-slate-600">
                Zona horaria: {summary.timezone}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              disabled={refreshing}
              onClick={handleRefresh}
            >
              <RefreshCw
                className={`h-4 w-4 text-primary ${refreshing ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>Actualizar</span>
            </Button>
            <Button
              variant="secondary"
              disabled={loggingOut}
              onClick={() => void handleLogout()}
            >
              <LogOut className="h-4 w-4 text-danger" aria-hidden="true" />
              <span>Salir</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="p-4 sm:p-6">
        <div className="mx-auto max-w-5xl space-y-6">
          <section className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  Estadísticas de uso
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  Salas activas en este momento:{" "}
                  <span className="font-semibold text-primary">
                    {formatNumber(summary.active_rooms_now)}
                  </span>{" "}
                  • Actualizado el {formatDateTimeChicago(summary.generated_at)}
                </p>
              </div>

              <nav
                aria-label="Periodo de consulta"
                className="flex flex-wrap gap-1.5"
              >
                {WINDOW_OPTIONS.map((days) => {
                  const active = selectedDays === days;
                  return (
                    <Link
                      key={days}
                      href={`/stats?days=${days}`}
                      prefetch={false}
                      aria-current={active ? "page" : undefined}
                      className={`inline-flex min-h-11 items-center rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all duration-200 ${
                        active
                          ? "border-primary bg-indigo-50 text-primary"
                          : "border-slate-200 bg-surface text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {days === 365 ? "1 año" : `${days} días`}
                    </Link>
                  );
                })}
              </nav>
            </div>
          </section>

          <section
            aria-label="Indicadores principales"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <div className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm">
              <div className="flex items-center gap-2 text-slate-600">
                <Layers className="h-4 w-4 text-primary" aria-hidden="true" />
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Salas creadas
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-900">
                {formatNumber(win.rooms_created)}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Histórico total: {formatNumber(all.rooms_created)} salas
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm">
              <div className="flex items-center gap-2 text-slate-600">
                <Users className="h-4 w-4 text-primary" aria-hidden="true" />
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Jugadores unidos
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-900">
                {formatNumber(win.players_joined)}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                Promedio: {win.avg_players_per_match} por partida • TV:{" "}
                {formatNumber(win.spectators_joined)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm">
              <div className="flex items-center gap-2 text-slate-600">
                <Gamepad2 className="h-4 w-4 text-accent" aria-hidden="true" />
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Partidas y rondas
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-900">
                {formatNumber(win.matches_started)}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                {formatNumber(win.matches_finished)} terminadas ({completionRate}
                %) • {formatNumber(win.total_rounds_scheduled)} rondas
              </p>
            </div>

            <div className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm">
              <div className="flex items-center gap-2 text-slate-600">
                <Download className="h-4 w-4 text-success" aria-hidden="true" />
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Turnos y descargas
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-900">
                {formatNumber(win.turns_submitted)}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                {formatNumber(win.drawings_submitted)} dibujos •{" "}
                {formatNumber(exportsWindow)} descargas ({formatNumber(exportsAll)}{" "}
                hist.)
              </p>
            </div>
          </section>

          <section
            aria-labelledby="actividad-diaria-titulo"
            className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="h-5 w-5 text-primary" aria-hidden="true" />
                <h2
                  id="actividad-diaria-titulo"
                  className="text-lg font-semibold text-slate-900"
                >
                  Actividad por día (últimos {summary.window_days} días)
                </h2>
              </div>
              <div className="flex items-center gap-4 text-xs font-medium text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-primary" />
                  <span>Salas</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-accent" />
                  <span>Partidas</span>
                </span>
              </div>
            </div>

            <div className="mt-4">
              <svg
                viewBox={`0 0 ${Math.max(summary.daily_series.length * 22, 220)} 148`}
                role="img"
                aria-label="Gráfica diaria de salas creadas y partidas iniciadas"
                className="h-40 w-full"
              >
                <line
                  x1="0"
                  y1="124"
                  x2={Math.max(summary.daily_series.length * 22, 220)}
                  y2="124"
                  stroke="#e2e8f0"
                  strokeWidth="1"
                />
                {summary.daily_series.map((point, idx) => {
                  const slotX = idx * 22;
                  const roomsH = Math.round(
                    (point.rooms_created / maxDaily) * 112,
                  );
                  const matchesH = Math.round(
                    (point.matches_started / maxDaily) * 112,
                  );
                  return (
                    <g key={point.day}>
                      <title>
                        {`${point.day}: ${point.rooms_created} salas, ${point.matches_started} partidas, ${point.players_joined} jugadores`}
                      </title>
                      <rect
                        x={slotX + 3}
                        y={124 - Math.max(roomsH, point.rooms_created > 0 ? 3 : 0)}
                        width="7"
                        height={Math.max(roomsH, point.rooms_created > 0 ? 3 : 0)}
                        rx="2"
                        fill="#4f46e5"
                      />
                      <rect
                        x={slotX + 11}
                        y={
                          124 -
                          Math.max(matchesH, point.matches_started > 0 ? 3 : 0)
                        }
                        width="7"
                        height={Math.max(
                          matchesH,
                          point.matches_started > 0 ? 3 : 0,
                        )}
                        rx="2"
                        fill="#f97316"
                      />
                    </g>
                  );
                })}
              </svg>
              {summary.daily_series.length > 0 ? (
                <div className="mt-1 flex justify-between text-xs text-slate-500">
                  <span>{formatShortDay(summary.daily_series[0].day)}</span>
                  <span>
                    {formatShortDay(
                      summary.daily_series[
                        Math.floor(summary.daily_series.length / 2)
                      ].day,
                    )}
                  </span>
                  <span>
                    {formatShortDay(
                      summary.daily_series[summary.daily_series.length - 1].day,
                    )}
                  </span>
                </div>
              ) : null}
            </div>
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section
              aria-labelledby="horarios-uso-titulo"
              className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Clock className="h-5 w-5 text-accent" aria-hidden="true" />
                  <h2
                    id="horarios-uso-titulo"
                    className="text-lg font-semibold text-slate-900"
                  >
                    Uso por hora del día
                  </h2>
                </div>
                <span className="rounded-full bg-orange-50 px-2.5 py-1 text-xs font-semibold text-orange-700">
                  {peakHour !== null
                    ? `Hora pico: ${formatHourLabel(peakHour)}`
                    : "Sin actividad aún"}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Turnos y partidas agrupados por hora local ({summary.timezone}).
              </p>

              <div className="mt-4">
                <svg
                  viewBox="0 0 480 140"
                  role="img"
                  aria-label="Distribución de actividad de las 00:00 a las 23:00 horas"
                  className="h-36 w-full"
                >
                  <line
                    x1="0"
                    y1="116"
                    x2="480"
                    y2="116"
                    stroke="#e2e8f0"
                    strokeWidth="1"
                  />
                  {summary.hourly_distribution.map((h) => {
                    const value = Math.max(
                      h.turns_submitted,
                      h.matches_started,
                      h.rooms_created,
                    );
                    const barH = Math.round((value / maxHourly) * 104);
                    const x = h.hour * 20 + 3;
                    return (
                      <g key={h.hour}>
                        <title>
                          {`${formatHourLabel(h.hour)}: ${h.rooms_created} salas, ${h.matches_started} partidas, ${h.turns_submitted} turnos`}
                        </title>
                        <rect
                          x={x}
                          y={116 - Math.max(barH, value > 0 ? 3 : 0)}
                          width="14"
                          height={Math.max(barH, value > 0 ? 3 : 0)}
                          rx="3"
                          fill={h.hour === peakHour ? "#f97316" : "#4f46e5"}
                        />
                      </g>
                    );
                  })}
                </svg>
                <div className="mt-1 flex justify-between font-mono text-xs text-slate-500">
                  <span>00:00</span>
                  <span>06:00</span>
                  <span>12:00</span>
                  <span>18:00</span>
                  <span>23:00</span>
                </div>
              </div>
            </section>

            <section
              aria-labelledby="dias-semana-titulo"
              className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calendar className="h-5 w-5 text-primary" aria-hidden="true" />
                  <h2
                    id="dias-semana-titulo"
                    className="text-lg font-semibold text-slate-900"
                  >
                    Uso por día de la semana
                  </h2>
                </div>
                <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-primary">
                  {peakWeekday
                    ? `Día más activo: ${peakWeekday}`
                    : "Sin actividad aún"}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Jugadores unidos y partidas iniciadas de lunes a domingo.
              </p>

              <div className="mt-4 space-y-2.5">
                {summary.weekday_distribution.map((w) => {
                  const label = WEEKDAY_LABELS[w.isodow] ?? `Día ${w.isodow}`;
                  const value = Math.max(w.players_joined, w.matches_started);
                  const barW = Math.round((value / maxWeekday) * 200);
                  return (
                    <div
                      key={w.isodow}
                      className="grid grid-cols-12 items-center gap-2 text-xs"
                    >
                      <span className="col-span-2 font-semibold text-slate-700">
                        {label}
                      </span>
                      <div className="col-span-6">
                        <svg
                          viewBox="0 0 200 12"
                          aria-hidden="true"
                          className="h-3 w-full"
                        >
                          <rect
                            x="0"
                            y="0"
                            width="200"
                            height="12"
                            rx="6"
                            fill="#f1f5f9"
                          />
                          {value > 0 ? (
                            <rect
                              x="0"
                              y="0"
                              width={Math.max(barW, 8)}
                              height="12"
                              rx="6"
                              fill="#4f46e5"
                            />
                          ) : null}
                        </svg>
                      </div>
                      <span className="col-span-4 text-right font-mono text-slate-600">
                        {w.matches_started} part. / {w.players_joined} jug.
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          <section
            aria-label="Desglose de modos, categorías y descargas"
            className="grid grid-cols-1 gap-4 md:grid-cols-3"
          >
            <div className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-900">
                Duración elegida
              </h3>
              <ul className="mt-3 divide-y divide-slate-100 text-sm">
                {summary.breakdowns.by_round_mode.map((item) => (
                  <li
                    key={item.key}
                    className="flex items-center justify-between py-2"
                  >
                    <span className="text-slate-700">
                      {ROUND_MODE_LABELS[item.key as RoundMode] ?? item.key}
                    </span>
                    <span className="font-mono font-semibold text-slate-900">
                      {formatNumber(item.count)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-900">
                Paquetes de palabras
              </h3>
              <ul className="mt-3 divide-y divide-slate-100 text-sm">
                {summary.breakdowns.by_prompt_category.map((item) => (
                  <li
                    key={item.key}
                    className="flex items-center justify-between py-2"
                  >
                    <span className="text-slate-700">
                      {CATEGORY_LABELS[item.key as PromptCategory] ?? item.key}
                    </span>
                    <span className="font-mono font-semibold text-slate-900">
                      {formatNumber(item.count)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-900">
                Descargas y recursos
              </h3>
              <ul className="mt-3 divide-y divide-slate-100 text-sm">
                {summary.breakdowns.by_export_format.map((item) => (
                  <li
                    key={item.key}
                    className="flex items-center justify-between py-2"
                  >
                    <span className="text-slate-700">
                      {EXPORT_FORMAT_LABELS[item.key] ?? item.key}
                    </span>
                    <span className="font-mono font-semibold text-slate-900">
                      {formatNumber(item.count)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section
            aria-labelledby="partidas-recientes-titulo"
            className="rounded-xl border border-slate-100 bg-surface p-6 shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2
                  id="partidas-recientes-titulo"
                  className="text-lg font-semibold text-slate-900"
                >
                  Partidas recientes
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Últimas 20 partidas registradas (sin apodos ni datos
                  personales).
                </p>
              </div>

              <div className="flex w-full items-center gap-2 sm:w-auto">
                <input
                  type="text"
                  aria-label="Filtrar partidas recientes"
                  placeholder="Filtrar por modo, tema o estado..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(0);
                  }}
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-surface px-3 py-2 text-sm text-slate-900 placeholder:text-muted focus:border-primary focus:outline-2 focus:outline-primary sm:w-64"
                />
                {searchQuery.length > 0 ? (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setSearchQuery("");
                      setPage(0);
                    }}
                  >
                    Limpiar
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="mt-4 rounded-xl bg-surface shadow-sm">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="bg-slate-50 text-sm font-medium text-primary">
                    <th scope="col" className="rounded-tl-xl px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => handleToggleSort("started_at")}
                        className="inline-flex min-h-11 items-center gap-1 font-semibold hover:underline"
                      >
                        <span>Fecha y hora</span>
                        <ArrowDownUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </th>
                    <th scope="col" className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => handleToggleSort("player_count")}
                        className="inline-flex min-h-11 items-center gap-1 font-semibold hover:underline"
                      >
                        <span>Jug.</span>
                        <ArrowDownUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </th>
                    <th
                      scope="col"
                      className="hidden px-3 py-2.5 sm:table-cell"
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleSort("total_rounds")}
                        className="inline-flex min-h-11 items-center gap-1 font-semibold hover:underline"
                      >
                        <span>Rondas</span>
                        <ArrowDownUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </th>
                    <th
                      scope="col"
                      className="hidden px-3 py-2.5 md:table-cell"
                    >
                      Modo y tema
                    </th>
                    <th scope="col" className="rounded-tr-xl px-3 py-2.5">
                      Estado
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleMatches.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-3 py-8 text-center text-sm text-slate-500"
                      >
                        No hay partidas registradas que coincidan con el filtro.
                      </td>
                    </tr>
                  ) : (
                    visibleMatches.map((m) => (
                      <tr
                        key={m.id}
                        className="border-b border-slate-100 transition-colors hover:bg-slate-50"
                      >
                        <td className="min-w-0 px-3 py-3 text-slate-900">
                          <div className="font-medium">
                            {formatDateTimeChicago(m.started_at)}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 md:hidden">
                            {m.total_rounds} rondas •{" "}
                            {ROUND_MODE_LABELS[m.round_mode] ?? m.round_mode} •{" "}
                            {CATEGORY_LABELS[m.prompt_category] ??
                              m.prompt_category}
                          </div>
                        </td>
                        <td className="px-3 py-3 font-mono font-semibold text-slate-900">
                          {m.player_count}
                        </td>
                        <td className="hidden px-3 py-3 font-mono text-slate-700 sm:table-cell">
                          {m.total_rounds}
                        </td>
                        <td className="hidden px-3 py-3 text-xs text-slate-600 md:table-cell">
                          {ROUND_MODE_LABELS[m.round_mode] ?? m.round_mode} •{" "}
                          {CATEGORY_LABELS[m.prompt_category] ??
                            m.prompt_category}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              m.completed
                                ? "bg-green-100 text-green-800"
                                : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {m.completed ? "Completada" : "En curso"}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {filteredMatches.length > PAGE_SIZE ? (
              <div className="mt-4 flex items-center justify-between gap-2 text-xs text-slate-600">
                <span>
                  Página {safePage + 1} de {totalPages}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    disabled={safePage <= 0}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Anterior</span>
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={safePage >= totalPages - 1}
                    onClick={() =>
                      setPage((p) => Math.min(totalPages - 1, p + 1))
                    }
                  >
                    <span>Siguiente</span>
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ) : null}
          </section>

          <HonorRollSection
            initialEntries={honorRollEntries}
            loadError={honorRollError}
          />
        </div>
      </main>
    </div>
  );
}
