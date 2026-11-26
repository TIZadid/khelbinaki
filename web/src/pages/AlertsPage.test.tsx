import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AlertsPage } from "./AlertsPage";

const ACCOUNT = { name: "Mehedi", phone: null, username: "mehedi", reachable: true, note: "", regions: ["sylhet"] };

/** A signed-in person whose alerts are currently `alerts`. */
function stubApi(alerts = { on: false, regions: [] as string[], boards: [] as string[] }) {
  const calls: { url: string; method: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, method, body });
      if (url.endsWith("/me/alerts") && method === "PUT") return Response.json({ on: true, ...(body as object) });
      if (url.endsWith("/me/alerts") && method === "DELETE") return Response.json({ on: false, regions: [], boards: [] });
      if (url.endsWith("/me/alerts")) return Response.json(alerts);
      if (url.endsWith("/me") && method === "PUT") return Response.json({ account: { ...ACCOUNT, ...(body as object) } });
      if (url.endsWith("/me")) return Response.json({ account: ACCOUNT, posts: [] });
      return Response.json({});
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.history.pushState(null, "", "/");
});

describe("AlertsPage", () => {
  it("asks a signed-out visitor to sign in with Telegram", () => {
    stubApi();
    render(<AlertsPage />);
    expect(screen.getByRole("button", { name: /continue with telegram/i })).toBeInTheDocument();
  });

  it("starts from the account's places and turns alerts on for the chosen boards", async () => {
    window.localStorage.setItem("khelbinaki.session.v1", "s".repeat(43));
    window.history.pushState(null, "", "/alerts?board=opp");
    const calls = stubApi();
    render(<AlertsPage />);

    expect(await screen.findByText(/off\. pick below/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /remove sylhet/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /opponent lagbe/i })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: /turn on alerts/i }));

    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/me/alerts") && c.method === "PUT")).toBe(true));
    const put = calls.find((c) => c.url.endsWith("/me/alerts") && c.method === "PUT");
    expect(put?.body).toEqual({ boards: ["gk_needed", "opponent_needed"], regions: ["sylhet"] });
    expect(await screen.findByText(/on for gk lagbe and opponent lagbe, in sylhet/i)).toBeInTheDocument();
  });

  it("turns alerts off", async () => {
    window.localStorage.setItem("khelbinaki.session.v1", "s".repeat(43));
    const calls = stubApi({ on: true, regions: [], boards: ["gk_needed"] });
    render(<AlertsPage />);
    fireEvent.click(await screen.findByRole("button", { name: /turn off/i }));
    await waitFor(() => expect(calls.some((c) => c.method === "DELETE")).toBe(true));
    expect(await screen.findByText(/off\. pick below/i)).toBeInTheDocument();
  });
});
