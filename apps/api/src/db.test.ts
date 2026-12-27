import type * as Db from "@api/db";
import { beforeAll, describe, expect, it } from "vitest";

let prisma: typeof Db.prisma;

describe("@api/db package import", () => {
  beforeAll(async () => {
    ({ prisma } = await import("@api/db"));
  });

  it("runs a query through the package-name import", async () => {
    const userCount = await prisma.user.count();

    expect(userCount).toBeGreaterThanOrEqual(0);
  });
});
