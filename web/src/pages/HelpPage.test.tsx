import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HelpPage } from "./HelpPage";

describe("HelpPage", () => {
  it("opens an answer when its question is tapped", () => {
    render(<HelpPage />);
    const question = screen.getByRole("button", { name: /who can see my phone number/i });
    expect(question).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(question);
    expect(question).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/numbers are never on the board/i)).toBeInTheDocument();
  });

  it("walks hosts and players through the flow, step by step", () => {
    render(<HelpPage />);
    expect(screen.getByRole("tabpanel", { name: /i'm hosting/i })).toHaveTextContent(/sign in with telegram/i);
    fireEvent.click(screen.getByRole("tab", { name: /i'm playing/i }));
    expect(screen.getByRole("tabpanel", { name: /i'm playing/i })).toHaveTextContent(/tap i'm in/i);
  });

  it("finds answers by words people use, and says when nothing matches", () => {
    render(<HelpPage />);
    fireEvent.change(screen.getByLabelText(/search help/i), { target: { value: "install" } });
    expect(screen.getByRole("button", { name: /home screen like an app/i })).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByRole("button", { name: /does it cost anything/i })).toBeNull();

    fireEvent.change(screen.getByLabelText(/search help/i), { target: { value: "zzzz" } });
    expect(screen.getByText(/no answer matches/i)).toBeInTheDocument();
  });
});
