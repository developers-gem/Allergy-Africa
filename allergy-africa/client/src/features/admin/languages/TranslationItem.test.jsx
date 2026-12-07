import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { languageAdminApi } from "@/api/services.js";
import { TranslationItem } from "./TranslationItem.jsx";

vi.mock("@/api/services.js", () => ({ languageAdminApi: { review: vi.fn().mockResolvedValue({}), updateTranslation: vi.fn(), deleteTranslation: vi.fn() } }));

const language = { code: "ha", name: "Hausa", direction: "ltr" };
const t = { id: "t1", kind: "phrase", text: "Hausa text", backTranslation: "", dialect: null, origin: "ai_generated", aiModel: "test/model", aiGenerated: true, aiUnreviewed: true, reviewStatus: "unreviewed", nativeSpeakerVerified: false, label: "ai_generated_unreviewed", textBy: null, reviewedBy: null, reviewNotes: "", version: 0 };
const renderItem = (props) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ul>
        <TranslationItem t={t} language={language} dialects={[]} me="me" reviewer={null} canManage={false} onChanged={vi.fn()} {...props} />
      </ul>
    </QueryClientProvider>,
  );

describe("translation review controls", () => {
  it("tells editors who aren't assigned reviewers that they can't approve", () => {
    renderItem();
    expect(screen.getByText("AI-generated · not reviewed")).toBeInTheDocument();
    expect(screen.getByText(/Drafted by AI \(test\/model\)/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.getByText("Only reviewers assigned to Hausa can approve or reject this.")).toBeInTheDocument();
  });

  it("lets a native-speaker reviewer approve, and records the native-speaker check", async () => {
    const user = userEvent.setup();
    renderItem({ reviewer: { nativeSpeaker: true } });
    await user.click(screen.getByRole("button", { name: "Approve as native speaker" }));
    expect(languageAdminApi.review).toHaveBeenCalledWith("phrase", "t1", { action: "approve", nativeSpeakerVerified: true, notes: "" });
  });

  it("does not let reviewers approve text they wrote", () => {
    renderItem({ reviewer: { nativeSpeaker: false }, t: { ...t, origin: "human", aiGenerated: false, aiUnreviewed: false, label: "unreviewed", textBy: { id: "me", name: "Me" } } });
    expect(screen.getByRole("button", { name: "Approve" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Approve as native speaker" })).toBeNull();
    expect(screen.getByText(/another reviewer must approve it/)).toBeInTheDocument();
  });
});
