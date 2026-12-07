import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiRequestError } from "@/api/http.js";
import { AllergenChip } from "./AllergenChip.jsx";
import { ConfirmButton } from "./ConfirmButton.jsx";
import { ErrorState } from "./ErrorState.jsx";
import { RiskBadge, RiskLegend } from "./Risk.jsx";

describe("common components", () => {
  it("AllergenChip distinguishes may-contain from contains", () => {
    const { rerender } = render(<AllergenChip name="Fish" />);
    expect(screen.queryByText(/may contain/)).not.toBeInTheDocument();
    rerender(<AllergenChip name="Fish" level="may_contain" />);
    expect(screen.getByText(/may contain/)).toBeInTheDocument();
  });

  it("ErrorState shows the message, request reference and retry", async () => {
    const onRetry = vi.fn();
    render(<ErrorState error={new ApiRequestError({ status: 500, message: "Server broke", requestId: "req-1" })} onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Server broke");
    expect(screen.getByText("Reference: req-1")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("ConfirmButton requires two clicks", async () => {
    const onConfirm = vi.fn().mockResolvedValue();
    render(<ConfirmButton onConfirm={onConfirm} />);
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Confirm delete" }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("ConfirmButton opens a dialog that can be cancelled without acting", async () => {
    const onConfirm = vi.fn();
    render(<ConfirmButton title="Delete this answer?" onConfirm={onConfirm} />);
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("alertdialog", { name: "Delete this answer?" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("ConfirmButton keeps the dialog open and shows the error when the action fails", async () => {
    render(<ConfirmButton onConfirm={vi.fn().mockRejectedValue(new Error("Server said no"))} />);
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await userEvent.click(screen.getByRole("button", { name: "Confirm delete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Server said no");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("risk levels are told apart by words, not only colour", () => {
    render(
      <>
        <RiskBadge level="high" />
        <RiskBadge level="possible" />
        <RiskBadge level="unknown" />
        <RiskLegend />
      </>,
    );
    for (const label of ["High risk", "Possible risk", "Unknown"]) expect(screen.getAllByText(label).length).toBe(2);
    expect(screen.getByText(/No level means/)).toBeInTheDocument();
  });

  it("AllergenChip names the level for screen readers", () => {
    render(<AllergenChip name="Peanut" highlight />);
    expect(screen.getByText("(contains)")).toHaveClass("sr-only");
    expect(screen.getByText(", you avoid this")).toHaveClass("sr-only");
  });
});
