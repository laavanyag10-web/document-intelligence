import { describe, expect, it } from "vitest";
import { API_BASE_URL, httpClient } from "../src/api/httpClient";

describe("httpClient", () => {
  it("configures the gateway base URL", () => {
    expect(httpClient.defaults.baseURL).toBe(API_BASE_URL);
  });
});
