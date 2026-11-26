import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PublicPost } from "@/lib/api";
import { PostPage } from "./PostPage";

const NOW = new Date("2026-10-01T12:00:00.000Z"); // 6:00 PM Dhaka

const base: PublicPost = {
  id: "p1",
  listing_type: "gk_needed",
  team_name: null,
  players_per_side: 5,
  host_name: "Rafi",
  area: "Mirpur",
  district: "dhaka",
  division: "div-dhaka",
  turf_name: "Kings Arena",
  start_datetime: "2026-10-01T13:30:00.000Z",
  duration_minutes: 60,
  cost_per_head: 150,
  slots_needed: 2,
  notes: "Bring gloves",
  status: "open",
  created_at: "2026-10-01 08:00:00",
};

/**
 * Fakes the API: the post, plus (when signed in) who's looking, the host's
 * requests, and the account.
 */
function serve(post: PublicPost | null | Error, viewer = { host: false, request: null as string | null }) {
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    if (post instanceof Error) throw post;
    if (url.endsWith("/p1/me")) return Response.json(viewer);
    if (url.endsWith("/me")) {
      return Response.json({ account: { name: "Mehedi", phone: "8801912345678", username: null, reachable: true, note: "", regions: [] }, posts: [] });
    }
    if (url.endsWith("/p1/requests") && init?.method === "POST") return Response.json({ ok: true }, { status: 201 });
    if (url.endsWith("/p1/requests")) {
      return Response.json({ requests: [{ id: "r1", name: "Sakib", note: "3 yrs in goal", status: "pending", created_at: "", verified: true, username: null }] });
    }
    if (url.includes("/requests/r1/accept")) return Response.json({ ok: true, changed: true });
    return post
      ? new Response(JSON.stringify({ post }), { status: 200 })
      : new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

const signIn = () => window.localStorage.setItem("khelbinaki.session.v1", "s".repeat(43));

afterEach(() => window.localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("PostPage", () => {
  it("shows the post and offers I'm in, explaining what happens next", async () => {
    const fetchMock = serve(base);
    render(<PostPage id="p1" now={NOW} />);

    expect(await screen.findByRole("heading", { level: 1, name: "Mirpur" })).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/posts\/p1$/);
    expect(screen.getByText("Kings Arena · Dhaka")).toBeInTheDocument();
    expect(screen.getByText("7:30")).toBeInTheDocument();
    expect(screen.getByText("Bring gloves")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /i'm in/i })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: /what happens next/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /share to a group/i })).toBeInTheDocument();
    expect(screen.queryByText(/01712/)).toBeNull();
    await waitFor(() => expect(document.title).toMatch(/^Mirpur · 7:30 PM/));
  });

  it("shows an opponent post as the team versus you, priced per team", async () => {
    const opponent = { ...base, listing_type: "opponent_needed" as const, team_name: "FC Mirpur", players_per_side: 6, cost_per_head: 1500 };
    serve(opponent);
    render(<PostPage id="p1" now={NOW} />);

    expect(await screen.findByRole("heading", { level: 1, name: "FC Mirpur" })).toBeInTheDocument();
    expect(screen.getByText("Cost per team")).toBeInTheDocument();
    expect(screen.getByText("6-a-side")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /we'll play/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /opponent lagbe/i })).toHaveAttribute("href", "/opponent-lagbe");
    expect(screen.queryByText(/keepers needed/i)).toBeNull();
  });

  it("asks a signed-out player to sign in with Telegram first", async () => {
    serve(base);
    render(<PostPage id="p1" now={NOW} />);
    fireEvent.click(await screen.findByRole("button", { name: /i'm in/i }));
    expect(await screen.findByRole("button", { name: /continue with telegram/i })).toBeInTheDocument();
  });

  it("sends I'm in with a note, then shows it's waiting for the host", async () => {
    signIn();
    const fetchMock = serve(base);
    render(<PostPage id="p1" now={NOW} />);
    fireEvent.click(await screen.findByRole("button", { name: /i'm in/i }));
    fireEvent.change(await screen.findByLabelText(/a note for the host/i), { target: { value: "Can stay 90 min" } });
    fireEvent.click(screen.getByRole("button", { name: /send to the host/i }));
    expect(await screen.findByText(/waiting for the host/i)).toBeInTheDocument();
    const sent = fetchMock.mock.calls.find(([url, init]) => url.endsWith("/p1/requests") && init?.method === "POST");
    expect(JSON.parse(String(sent?.[1]?.body))).toEqual({ note: "Can stay 90 min" });
  });

  it("shows the host their requests and lets them accept", async () => {
    signIn();
    const fetchMock = serve(base, { host: true, request: null });
    render(<PostPage id="p1" now={NOW} />);
    expect(await screen.findByText("Sakib")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /mark filled/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /edit/i })).toHaveAttribute("href", "/p/p1/edit");
    expect(screen.queryByRole("button", { name: /i'm in/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /accept/i }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url.includes("/requests/r1/accept"))).toBe(true));
  });

  it("hides contact actions once the game is filled", async () => {
    serve({ ...base, status: "filled" });
    render(<PostPage id="p1" now={NOW} />);
    expect(await screen.findByText(/host has found a keeper/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /i'm in/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /share/i })).toBeNull();
  });

  it("hides contact actions once the match has started", async () => {
    serve({ ...base, start_datetime: "2026-10-01T11:00:00.000Z" });
    render(<PostPage id="p1" now={NOW} />);
    expect(await screen.findByText(/match has already started/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /i'm in/i })).toBeNull();
  });

  it("says when a post does not exist", async () => {
    serve(null);
    render(<PostPage id="p1" now={NOW} />);
    expect(await screen.findByText(/doesn't exist/i)).toBeInTheDocument();
  });

  it("offers a retry when loading fails", async () => {
    const fetchMock = serve(new Error("offline"));
    render(<PostPage id="p1" now={NOW} />);
    fireEvent.click(await screen.findByRole("button", { name: /try again/i }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
