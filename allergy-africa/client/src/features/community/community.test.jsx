import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { describeLogDetails } from "@/features/admin/community/shared.js";
import { authState, signedIn } from "@/test/mockAuth.js";
import { AnswerItem } from "./AnswerItem.jsx";
import { describeNotification, notificationLink } from "./constants.js";
import { highlightSegments } from "./highlight.js";
import { PostBody, SafetyBanner, StatusBanner } from "./PostParts.jsx";
import { QuestionCard } from "./QuestionCard.jsx";

vi.mock("@/context/AuthContext.jsx", () => ({ useAuth: () => authState.current }));
vi.mock("@/hooks/queries.js", async (orig) => ({ ...(await orig()), useAiStatus: () => ({ data: { configured: false } }) }));

const wrap = (ui) => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);
const author = { id: "u2", displayName: "Bola", avatarUrl: null, badge: null };
const question = { id: "q1", language: { code: "en", name: "English" }, canAnswer: true };
const answer = (over = {}) => ({
  id: "a1",
  questionId: "q1",
  author,
  status: "published",
  body: "Egusi soup usually contains crayfish.",
  origin: "human",
  ai: null,
  screening: [],
  safety: null,
  moderation: null,
  moderatorEdited: null,
  editedAt: null,
  isOwn: false,
  canEdit: false,
  canDelete: false,
  likeCount: 2,
  liked: false,
  canLike: true,
  commentCount: 0,
  comments: [],
  createdAt: "2026-11-01T00:00:00Z",
  ...over,
});

beforeEach(() => {
  authState.current = signedIn();
});

describe("highlightSegments", () => {
  it("splits text around flagged excerpts and skips links, missing and overlapping excerpts", () => {
    const text = "Jollof is safe for everyone. Ask the cook.";
    const segs = highlightSegments(text, [
      { kind: "safety_claim", excerpt: "Jollof is safe for everyone." },
      { kind: "uncertain", excerpt: "is safe" },
      { kind: "links", excerpt: "Ask" },
      { kind: "uncertain", excerpt: "not in the text" },
    ]);
    expect(segs).toEqual([{ text: "Jollof is safe for everyone.", flag: expect.objectContaining({ kind: "safety_claim" }) }, { text: " Ask the cook." }]);
    expect(segs.map((s) => s.text).join("")).toBe(text);
  });
});

describe("post parts", () => {
  it("highlights screened sentences and explains them once per kind", () => {
    wrap(<PostBody text="Peanut oil is always safe. Refined oils vary." flags={[{ kind: "safety_claim", excerpt: "Peanut oil is always safe.", message: "Nobody can promise that a food is safe for you." }]} />);
    const mark = document.querySelector("mark");
    expect(mark).toHaveTextContent("Peanut oil is always safe.");
    expect(screen.getByRole("list", { name: "Highlighted claims" })).toHaveTextContent("Safety claim");
  });

  it("warns readers about reported and flagged misinformation", () => {
    const { rerender } = wrap(<SafetyBanner safety={{ flag: "reported", note: "" }} />);
    expect(screen.getByText(/reported this as possibly dangerous allergy misinformation/)).toBeInTheDocument();
    rerender(<QueryClientProvider client={new QueryClient()}><MemoryRouter><SafetyBanner safety={{ flag: "flagged", note: "Cooking does not remove peanut protein." }} /></MemoryRouter></QueryClientProvider>);
    expect(screen.getByText(/Moderators flagged this/)).toBeInTheDocument();
    expect(screen.getByText(/Cooking does not remove peanut protein/)).toBeInTheDocument();
  });

  it("tells the author why a post is held", () => {
    wrap(<StatusBanner post={{ status: "pending", canEdit: true, moderation: { holdReasons: ["safety_claim"], reason: "" } }} />);
    expect(screen.getByRole("status")).toHaveTextContent(/Waiting for moderator approval.*says a food is safe/);
  });
});

describe("AnswerItem", () => {
  it("labels AI answers as AI-generated and not medical advice, and offers no edit", () => {
    wrap(<AnswerItem question={question} languages={[]} answer={answer({ origin: "ai", isOwn: true, canEdit: true, canDelete: true, canLike: false, ai: { label: "AI-generated", notice: "Check with the cook.", model: "m", sharedBy: author } })} />);
    const article = screen.getByRole("article", { name: "AI-generated answer" });
    expect(within(article).getByText("AI-generated · not medical advice")).toBeInTheDocument();
    expect(within(article).getByText(/Shared by Bola/)).toBeInTheDocument();
    expect(within(article).queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(within(article).getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("shows the helpful vote and report for someone else's human answer", () => {
    wrap(<AnswerItem question={question} languages={[]} answer={answer()} />);
    const article = screen.getByRole("article", { name: "Answer by Bola" });
    expect(within(article).getByRole("button", { name: "Helpful · 2" })).toBeEnabled();
    expect(within(article).getByRole("button", { name: "Report" })).toBeInTheDocument();
    expect(within(article).queryByText(/AI-generated/)).not.toBeInTheDocument();
  });

  it("disables voting on your own answer", () => {
    wrap(<AnswerItem question={question} languages={[]} answer={answer({ isOwn: true, canLike: false, canEdit: true })} />);
    expect(screen.getByRole("button", { name: "Helpful · 2" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Report" })).not.toBeInTheDocument();
  });
});

describe("QuestionCard", () => {
  it("shows the topic, language, status and safety warning", () => {
    wrap(
      <QuestionCard
        question={{ id: "q1", title: "Does ofe nsala contain crayfish?", excerpt: "", category: "dish", language: { code: "ig", name: "Igbo" }, links: { dish: null, ingredient: null, allergens: [] }, author, status: "pending", safety: { flag: "reported" }, locked: false, answerCount: 1, commentCount: 0, likeTotal: 0, saveCount: 0, viewCount: 3, saved: false, createdAt: "2026-11-01T00:00:00Z", lastActivityAt: "2026-11-01T00:00:00Z" }}
      />,
    );
    expect(screen.getByRole("link", { name: "Does ofe nsala contain crayfish?" })).toHaveAttribute("href", "/community/questions/q1");
    expect(screen.getByText("Answers in Igbo")).toBeInTheDocument();
    expect(screen.getByText("Waiting for moderator approval")).toBeInTheDocument();
    expect(screen.getByText("Reported: under review")).toBeInTheDocument();
  });
});

describe("notifications", () => {
  it("describes each notification type", () => {
    const actor = { displayName: "Bola" };
    expect(describeNotification({ type: "question_answered", actor, data: {} })).toBe("Bola answered your question");
    expect(describeNotification({ type: "question_answered", actor, data: { ai: true } })).toBe("Bola shared an AI-generated answer to your question");
    expect(describeNotification({ type: "answer_liked", actor, data: { count: 4 } })).toBe("4 people found your answer helpful");
    expect(describeNotification({ type: "moderation", data: { action: "hide", targetType: "answer" } })).toBe("Your answer was removed by a moderator");
    expect(describeNotification({ type: "community_standing", data: { status: "suspended" } })).toMatch(/suspended from posting/);
    expect(describeNotification({ type: "unknown" })).toBe("Community update");
  });

  it("links to the discussion, at the answer", () => {
    expect(notificationLink({ questionId: "q1", answerId: "a1" })).toBe("/community/questions/q1#answer-a1");
    expect(notificationLink({ type: "report_update", questionId: null })).toBeNull();
  });

  it("summarises moderation log details", () => {
    expect(describeLogDetails({ targetType: "answer", from: "pending", to: "hidden", reason: "Unsafe" })).toBe("answer · pending → hidden · “Unsafe”");
  });
});
