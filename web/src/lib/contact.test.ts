import { describe, expect, it } from "vitest";
import { formatPhone, postPath, postUrl } from "./contact";

describe("post links and phone numbers", () => {
  it("builds the post path and URL", () => {
    expect(postPath("aB3dE9xK2q")).toBe("/p/aB3dE9xK2q");
    expect(postUrl("aB3dE9xK2q", "https://khelbinaki.zlabz.workers.dev")).toBe("https://khelbinaki.zlabz.workers.dev/p/aB3dE9xK2q");
  });

  it("writes numbers the local way", () => {
    expect(formatPhone("8801712345678")).toBe("01712-345678");
  });
});
