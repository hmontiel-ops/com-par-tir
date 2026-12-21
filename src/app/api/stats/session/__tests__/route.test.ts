import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { POST } from "@/app/api/stats/session/route";

const ORIGINAL_ADMIN_KEY = process.env.ADMIN_STATS_KEY;

afterEach(() => {
  if (ORIGINAL_ADMIN_KEY === undefined) {
    delete process.env.ADMIN_STATS_KEY;
  } else {
    process.env.ADMIN_STATS_KEY = ORIGINAL_ADMIN_KEY;
  }
});

describe("POST /api/stats/session", () => {
  it("fails closed with 503 when ADMIN_STATS_KEY is unset", async () => {
    delete process.env.ADMIN_STATS_KEY;
    const req = new NextRequest("http://localhost:3000/api/stats/session", {
      method: "POST",
      body: JSON.stringify({ action: "login", key: "any" }),
      headers: { "content-type": "application/json" },
    });

    const res = await POST(req);
    expect(res.status).toBe(503);
  });

  it("refuses wrong passphrases with 401 and sets HttpOnly cookie on valid passphrase", async () => {
    process.env.ADMIN_STATS_KEY = "stats-passphrase-secret-321";

    const badRes = await POST(
      new NextRequest("http://localhost:3000/api/stats/session", {
        method: "POST",
        body: JSON.stringify({ action: "login", key: "wrong-key" }),
        headers: { "content-type": "application/json" },
      }),
    );
    expect(badRes.status).toBe(401);
    expect(badRes.headers.get("set-cookie")).toBeNull();

    const okRes = await POST(
      new NextRequest("http://localhost:3000/api/stats/session", {
        method: "POST",
        body: JSON.stringify({
          action: "login",
          key: "stats-passphrase-secret-321",
        }),
        headers: { "content-type": "application/json" },
      }),
    );
    expect(okRes.status).toBe(200);
    const setCookie = okRes.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain("cpt_stats_session=");
    expect(setCookie.toLowerCase()).toContain("httponly");

    const logoutRes = await POST(
      new NextRequest("http://localhost:3000/api/stats/session", {
        method: "POST",
        body: JSON.stringify({ action: "logout" }),
        headers: { "content-type": "application/json" },
      }),
    );
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get("set-cookie") ?? "").toContain("Max-Age=0");
  });
});
