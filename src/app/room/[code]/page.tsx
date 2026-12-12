import { Suspense, type ReactNode } from "react";
import { RoomShellClient } from "@/components/game/RoomShellClient";

async function RoomPageContent({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<ReactNode> {
  const { code } = await params;
  return <RoomShellClient code={code} />;
}

export default function RoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}): ReactNode {
  return (
    <Suspense
      fallback={
        <main className="min-h-dvh bg-background p-4 sm:p-6">
          <div className="mx-auto max-w-lg py-12">
            <div className="rounded-xl border border-slate-100 bg-surface p-6 text-center text-sm text-slate-600 shadow-sm">
              Cargando sala...
            </div>
          </div>
        </main>
      }
    >
      <RoomPageContent params={params} />
    </Suspense>
  );
}

