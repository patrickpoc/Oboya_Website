import { describe, expect, it } from "vitest";
import { isMockGateway } from "../mock-gateway";

describe("isMockGateway", () => {
  it("needs the literal flag", () => {
    expect(isMockGateway({ NODE_ENV: "development" })).toBe(false);
    expect(isMockGateway({ PAYMENTS_MOCK_GATEWAY: "1", NODE_ENV: "development" })).toBe(false);
    expect(isMockGateway({ PAYMENTS_MOCK_GATEWAY: "true", NODE_ENV: "development" })).toBe(true);
  });
  it("is ignored in production unless CI, and never on Vercel production", () => {
    expect(isMockGateway({ PAYMENTS_MOCK_GATEWAY: "true", NODE_ENV: "production" })).toBe(false);
    expect(isMockGateway({ PAYMENTS_MOCK_GATEWAY: "true", NODE_ENV: "production", CI: "1" })).toBe(true);
    expect(isMockGateway({ PAYMENTS_MOCK_GATEWAY: "true", NODE_ENV: "production", CI: "1", VERCEL_ENV: "production" })).toBe(false);
    expect(isMockGateway({ PAYMENTS_MOCK_GATEWAY: "true", NODE_ENV: "development", VERCEL_ENV: "production" })).toBe(false);
  });
});
