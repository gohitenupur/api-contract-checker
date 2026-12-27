import { VERSION } from "@api/core";
import { SERVICE_NAME } from "@api/shared";
import { describe, expect, it } from "vitest";

describe("workspace package imports", () => {
  it("imports core and shared by package name", () => {
    expect(VERSION).toBe("0.1.0");
    expect(SERVICE_NAME).toBe("api-contract-checker");
  });
});
