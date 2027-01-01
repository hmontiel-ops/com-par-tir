import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { proxy } from "@/proxy";
import { isApiPath, isPublicPath } from "@/utils/auth/routes";

const ORIGINAL_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ORIGINAL_SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

afterEach(() => {
  if (ORIGINAL_SUPABASE_URL === undefined) {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  } else {
    process.env.NEXT_PUBLIC_SUPABASE_URL = ORIGINAL_SUPABASE_URL;
  }

  if (ORIGINAL_SUPABASE_ANON_KEY === undefined) {
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  } else {
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = ORIGINAL_SUPABASE_ANON_KEY;
  }
});

describe("auth boundary allowlist", () => {
  it("allows documented public routes, self-gated stats routes, and static metadata files", () => {
    expect(isPublicPath("/")).toBe(true);
    expect(isPublicPath("/join")).toBe(true);
    expect(isPublicPath("/stats")).toBe(true);
    expect(isPublicPath("/api/stats/session")).toBe(true);
    expect(isPublicPath("/api/stats/honor-roll")).toBe(true);
    expect(isPublicPath("/manifest.webmanifest")).toBe(true);
    expect(isPublicPath("/favicon.ico")).toBe(true);
    expect(isPublicPath("/icon.svg")).toBe(true);
    expect(isPublicPath("/icon-192.png")).toBe(true);
    expect(isPublicPath("/api/health")).toBe(true);
    expect(isPublicPath("/api/cron/cleanup-rooms")).toBe(true);
  });

  it("denies protected routes and prefix-bypass lookalikes by default", () => {
    expect(isPublicPath("/join-admin")).toBe(false);
    expect(isPublicPath("/joins")).toBe(false);
    expect(isPublicPath("/stats-admin")).toBe(false);
    expect(isPublicPath("/stats/export")).toBe(false);
    expect(isPublicPath("/api/stats")).toBe(false);
    expect(isPublicPath("/api/stats/session/extra")).toBe(false);
    expect(isPublicPath("/api/stats/honor-roll/extra")).toBe(false);
    expect(isPublicPath("/api/cron")).toBe(false);
    expect(isPublicPath("/api/cron-admin")).toBe(false);
    expect(isPublicPath("/room/ABCD")).toBe(false);
    expect(isPublicPath("/api/rooms")).toBe(false);
    expect(isPublicPath("/api/rooms/create")).toBe(false);
    expect(isPublicPath("/admin")).toBe(false);
  });

  it("identifies API routes without matching sibling prefixes", () => {
    expect(isApiPath("/api")).toBe(true);
    expect(isApiPath("/api/rooms")).toBe(true);
    expect(isApiPath("/api-docs")).toBe(false);
  });
});

describe("proxy auth boundary (cookie-less requests)", () => {
  it("lets public pages, self-gated stats login page, and health check through without game cookies", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const homeRes = await proxy(new NextRequest("http://localhost:3000/"));
    expect(homeRes.status).toBe(200);
    expect(homeRes.headers.get("location")).toBeNull();

    const statsRes = await proxy(new NextRequest("http://localhost:3000/stats"));
    expect(statsRes.status).toBe(200);
    expect(statsRes.headers.get("location")).toBeNull();

    const healthRes = await proxy(
      new NextRequest("http://localhost:3000/api/health"),
    );
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers.get("location")).toBeNull();
  });

  it("fails closed on protected pages when unauthenticated or unconfigured", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const roomRes = await proxy(
      new NextRequest("http://localhost:3000/room/ABCD"),
    );
    expect(roomRes.status).toBe(307);
    expect(roomRes.headers.get("location")).toBe(
      "http://localhost:3000/?error=config",
    );
  });

  it("fails closed on protected API routes with JSON error", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const apiRes = await proxy(
      new NextRequest("http://localhost:3000/api/rooms"),
    );
    expect(apiRes.status).toBe(503);
    const body = (await apiRes.json()) as { error: string };
    expect(body.error).toBeTruthy();
  });
});
