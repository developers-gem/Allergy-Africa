import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { aiApi } from "@/api/services.js";
import { cn } from "@/lib/utils.js";
import { FEEDBACK_ISSUES } from "./labels.js";

/** "Was this helpful?" for one analysis. Guests prove ownership with the token returned by /ai/analyze. */
export function FeedbackForm({ result }) {
  const [rating, setRating] = useState(result.feedback?.rating ?? null);
  const [issues, setIssues] = useState(result.feedback?.issues ?? []);
  const [comment, setComment] = useState(result.feedback?.comment ?? "");
  const commentId = useId();
  const send = useMutation({ mutationFn: (body) => aiApi.feedback(result.id, body) });

  if (!result.id)
    return (
      <p className="text-xs text-muted-foreground">
        This check wasn&apos;t saved, so it can&apos;t be rated.
      </p>
    );

  const submit = (nextRating = rating, e) => {
    e?.preventDefault();
    send.mutate({
      rating: nextRating,
      issues: nextRating === "not_helpful" ? issues : [],
      comment: comment.trim(),
      ...(result.feedbackToken ? { feedbackToken: result.feedbackToken } : {}),
    });
  };
  const choose = (value) => {
    setRating(value);
    if (value === "helpful") submit("helpful");
  };

  return (
    <form
      onSubmit={(e) => submit(rating, e)}
      className="rounded-xl border p-4"
      aria-label="Feedback on this answer"
    >
      <fieldset>
        <legend className="text-sm font-semibold">Was this answer helpful?</legend>
        <div className="mt-2 flex gap-2">
          {[
            ["helpful", "Yes"],
            ["not_helpful", "No"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={rating === value}
              onClick={() => choose(value)}
              className={cn(
                "rounded-full border px-4 py-1.5 text-sm font-semibold",
                rating === value
                  ? "border-foreground bg-foreground text-background"
                  : "hover:bg-muted",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      {rating === "not_helpful" && (
        <div className="mt-4 space-y-3">
          <fieldset>
            <legend className="text-sm">What was wrong? (optional)</legend>
            <div className="mt-2 grid gap-1 sm:grid-cols-2">
              {Object.entries(FEEDBACK_ISSUES).map(([key, label]) => (
                <label key={key} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={issues.includes(key)}
                    onChange={(e) =>
                      setIssues(
                        e.target.checked ? [...issues, key] : issues.filter((x) => x !== key),
                      )
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor={commentId} className="text-sm">
              Tell us more (optional). Our reviewers read this to improve the checker.
            </label>
            <textarea
              id={commentId}
              rows={3}
              maxLength={2000}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              className="mt-1 w-full rounded-xl border bg-background p-3 text-sm"
            />
          </div>
          <button
            className="rounded-full bg-foreground px-5 py-2 text-sm font-semibold text-background disabled:opacity-50"
            disabled={send.isPending}
          >
            {send.isPending ? "Sending…" : "Send feedback"}
          </button>
        </div>
      )}
      <div aria-live="polite" className="mt-2 text-sm">
        {send.isSuccess && <p className="text-secondary">Thank you, your feedback was saved.</p>}
        {send.error && <p className="text-destructive">{send.error.message}</p>}
      </div>
    </form>
  );
}
