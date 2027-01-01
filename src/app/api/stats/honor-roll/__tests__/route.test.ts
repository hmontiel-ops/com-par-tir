import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/utils/supabase/admin", () => ({
  createAdminSupabaseClient: vi.fn(),
}));

import { POST } from "@/app/api/stats/honor-roll/route";
import {
  STATS_SESSION_COOKIE,
  mintStatsSessionToken,
} from "@/utils/auth/statsAdmin";
import { createAdminSupabaseClient } from "@/utils/supabase/admin";

const ORIGINAL_ADMIN_KEY = process.env.ADMIN_STATS_KEY;
const SAMPLE_UUID = "11111111-2222-3333-4444-555555555555";

afterEach(() => {
  vi.clearAllMocks();
  if (ORIGINAL_ADMIN_KEY === undefined) {
    delete process.env.ADMIN_STATS_KEY;
  } else {
    process.env.ADMIN_STATS_KEY = ORIGINAL_ADMIN_KEY;
  }
});

describe("POST /api/stats/honor-roll", () => {
  it("fails closed with 503 when ADMIN_STATS_KEY is unset", async () => {
    delete process.env.ADMIN_STATS_KEY;
    const req = new NextRequest("http://localhost:3000/api/stats/honor-roll", {
      method: "POST",
      body: JSON.stringify({ action: "delete", id: SAMPLE_UUID }),
      headers: { "content-type": "application/json" },
    });

    const res = await POST(req);
    expect(res.status).toBe(503);
    expect(createAdminSupabaseClient).not.toHaveBeenCalled();
  });

  it("refuses unauthenticated requests with 401", async () => {
    process.env.ADMIN_STATS_KEY = "honor-roll-test-secret";
    const req = new NextRequest("http://localhost:3000/api/stats/honor-roll", {
      method: "POST",
      body: JSON.stringify({ action: "delete", id: SAMPLE_UUID }),
      headers: { "content-type": "application/json" },
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(createAdminSupabaseClient).not.toHaveBeenCalled();
  });

  it("updates keep status and deletes entries when authenticated via signed HttpOnly cookie", async () => {
    const secret = "honor-roll-test-secret";
    process.env.ADMIN_STATS_KEY = secret;
    const token = mintStatsSessionToken(secret);

    const maybeSingleKeep = vi
      .fn()
      .mockResolvedValue({ data: { id: SAMPLE_UUID, is_kept: true }, error: null });
    const selectKeep = vi.fn().mockReturnValue({ maybeSingle: maybeSingleKeep });
    const eqKeep = vi.fn().mockReturnValue({ select: selectKeep });
    const updateMock = vi.fn().mockReturnValue({ eq: eqKeep });

    const maybeSingleDel = vi
      .fn()
      .mockResolvedValue({ data: { id: SAMPLE_UUID }, error: null });
    const selectDel = vi.fn().mockReturnValue({ maybeSingle: maybeSingleDel });
    const eqDel = vi.fn().mockReturnValue({ select: selectDel });
    const deleteMock = vi.fn().mockReturnValue({ eq: eqDel });

    vi.mocked(createAdminSupabaseClient).mockReturnValue({
      from: vi.fn().mockReturnValue({
        update: updateMock,
        delete: deleteMock,
      }),
    } as never);

    const keepRes = await POST(
      new NextRequest("http://localhost:3000/api/stats/honor-roll", {
        method: "POST",
        body: JSON.stringify({
          action: "toggle_keep",
          id: SAMPLE_UUID,
          is_kept: true,
        }),
        headers: {
          "content-type": "application/json",
          cookie: `${STATS_SESSION_COOKIE}=${token}`,
        },
      }),
    );
    expect(keepRes.status).toBe(200);

    const delRes = await POST(
      new NextRequest("http://localhost:3000/api/stats/honor-roll", {
        method: "POST",
        body: JSON.stringify({ action: "delete", id: SAMPLE_UUID }),
        headers: {
          "content-type": "application/json",
          cookie: `${STATS_SESSION_COOKIE}=${token}`,
        },
      }),
    );
    expect(delRes.status).toBe(200);
  });
});
