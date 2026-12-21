import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/utils/supabase/admin", () => ({
  createAdminSupabaseClient: vi.fn(),
}));

import { GET } from "@/app/api/cron/cleanup-rooms/route";
import { createAdminSupabaseClient } from "@/utils/supabase/admin";

const ORIGINAL_SECRET = process.env.CRON_SECRET;

afterEach(() => {
  vi.clearAllMocks();
  if (ORIGINAL_SECRET === undefined) {
    delete process.env.CRON_SECRET;
  } else {
    process.env.CRON_SECRET = ORIGINAL_SECRET;
  }
});

describe("GET /api/cron/cleanup-rooms", () => {
  it("fails closed with 503 when CRON_SECRET is unset", async () => {
    delete process.env.CRON_SECRET;
    const req = new NextRequest("http://localhost:3000/api/cron/cleanup-rooms", {
      headers: { authorization: "Bearer anything" },
    });

    const res = await GET(req);
    expect(res.status).toBe(503);
    expect(createAdminSupabaseClient).not.toHaveBeenCalled();
  });

  it("rejects missing or invalid bearer tokens with 401", async () => {
    process.env.CRON_SECRET = "super-secret-token-value-123456";

    const missingRes = await GET(
      new NextRequest("http://localhost:3000/api/cron/cleanup-rooms"),
    );
    expect(missingRes.status).toBe(401);

    const wrongLenRes = await GET(
      new NextRequest("http://localhost:3000/api/cron/cleanup-rooms", {
        headers: { authorization: "Bearer short" },
      }),
    );
    expect(wrongLenRes.status).toBe(401);

    const wrongTokenRes = await GET(
      new NextRequest("http://localhost:3000/api/cron/cleanup-rooms", {
        headers: { authorization: "Bearer super-secret-token-value-999999" },
      }),
    );
    expect(wrongTokenRes.status).toBe(401);
  });

  it("deletes expired rooms, prunes >365d usage_events, and returns counts", async () => {
    process.env.CRON_SECRET = "super-secret-token-value-123456";

    const fromMock = vi.fn((table: string) => {
      const rows =
        table === "rooms"
          ? [{ id: "room-1" }, { id: "room-2" }]
          : [{ id: "evt-1" }];
      const selectMock = vi.fn().mockResolvedValue({
        data: rows,
        error: null,
      });
      const ltMock = vi.fn().mockReturnValue({ select: selectMock });
      const deleteMock = vi.fn().mockReturnValue({ lt: ltMock });
      return { delete: deleteMock };
    });

    vi.mocked(createAdminSupabaseClient).mockReturnValue({
      from: fromMock,
    } as never);

    const res = await GET(
      new NextRequest("http://localhost:3000/api/cron/cleanup-rooms", {
        headers: { authorization: "Bearer super-secret-token-value-123456" },
      }),
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      deletedRooms: number;
      prunedUsageEvents: number;
      ranAt: string;
    };
    expect(body.deletedRooms).toBe(2);
    expect(body.prunedUsageEvents).toBe(1);
    expect(body.ranAt).toBeTruthy();
    expect(fromMock).toHaveBeenCalledWith("rooms");
    expect(fromMock).toHaveBeenCalledWith("usage_events");
  });
});
