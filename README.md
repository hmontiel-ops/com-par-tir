# COM-PAR-TIR

Juego de fiesta en cadena para celulares (estilo Telestrations): cada jugador escribe o elige una palabra, la dibuja, adivina el dibujo anterior y al final todos recorren cada libreta página por página para reírse de cómo se distorsionó la historia.

## Stack

- **Next.js (App Router)** + TypeScript
- **Tailwind CSS v4**
- **Supabase** (PostgreSQL + Anonymous Auth + Realtime)
- **Vercel**

## Desarrollo local

1. Copia `.env.example` a `.env.local` y completa las variables de Supabase.
2. Instala dependencias: `npm install`
3. Corre verificaciones:
   - `npm run check` (guardas del equipo)
   - `npm run typecheck`
   - `npm run lint`
   - `npm run test`
   - `npm run build`
4. Inicia el servidor de desarrollo: `npm run dev`

## Documentación del proyecto

- `AGENTS.md` — Arquitectura, reglas del proyecto y wrappers obligatorios
- `DESIGN_GUIDELINES.md` — Paleta, tipografía y reglas de UI/UX
- `DATABASE_SCHEMA.md` — Esquema, políticas RLS y RPCs
- `INFRASTRUCTURE.md` — Servicios, variables de entorno, migraciones y límites del plan
- `LEARNINGS.md` — Registro de aprendizajes del equipo

