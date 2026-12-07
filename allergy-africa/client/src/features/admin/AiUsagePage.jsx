import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { aiApi } from "@/api/services.js";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { TableScroll } from "@/components/common/TableScroll.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { FEEDBACK_ISSUES, MODES, SOURCE_LABELS } from "@/features/checker/labels.js";
import { DateRange } from "./ui/DateRange.jsx";
import { ExportButton } from "./ui/ExportButton.jsx";

const n = (v) => new Intl.NumberFormat().format(v ?? 0);
const money = (v, currency) =>
  `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 4 }).format(v ?? 0)} ${currency ?? ""}`.trim();

function Tile({ label, value, hint }) {
  return (
    <div className="rounded-2xl border p-4">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

/** AI usage, cost, errors and user feedback, for staff with ai:view. */
export function AiUsagePage() {
  const [days, setDays] = useState(30);
  const [range, setRange] = useState({ from: undefined, to: undefined });
  const ranged = Boolean(range.from || range.to);
  const [rating, setRating] = useState("not_helpful");
  const [page, setPage] = useState(1);
  const ids = { days: useId(), rating: useId() };
  const usage = useQuery({
    queryKey: ["ai-usage", days, range],
    queryFn: () => aiApi.usage(days, range),
    placeholderData: keepPreviousData,
    meta: { private: true },
  });
  const feedback = useQuery({
    queryKey: ["ai-feedback", rating, page],
    queryFn: () => aiApi.feedbackList({ rating: rating || undefined, page, limit: 10 }),
    placeholderData: keepPreviousData,
    meta: { private: true },
  });
  const t = usage.data?.totals;

  return (
    <div className="space-y-10">
      <title>AI usage — AllergyAfrica</title>
      <section aria-labelledby="ai-usage-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="ai-usage-heading" className="font-display text-3xl">
            AI usage
          </h2>
          <div className="rounded-2xl border bg-card p-4 shadow-sm grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:flex md:flex-wrap md:items-end [&>*:first-child]:min-[420px]:col-span-2 [&_select]:w-full md:[&_select]:w-auto">
            <label htmlFor={ids.days} className="sr-only">
              Period
            </label>
            <select
              id={ids.days}
              value={days}
              disabled={ranged}
              onChange={(e) => setDays(Number(e.target.value))}
              className="rounded-xl border bg-background p-2 text-sm disabled:opacity-50"
            >
              {[1, 7, 30, 90, 365].map((d) => (
                <option key={d} value={d}>
                  {d === 1 ? "Last 24 hours" : `Last ${d} days`}
                </option>
              ))}
            </select>
            <DateRange from={range.from} to={range.to} presets={[]} onChange={setRange} />
            <ExportButton path="/admin/ai/usage/export.csv" query={ranged ? range : { days }} label="Export requests (CSV)" />
          </div>
        </div>
        {ranged && <p className="mt-2 text-xs text-muted-foreground">Showing the chosen dates (UTC). Clear them to use the period list.</p>}
        {usage.isLoading && <LoadingState className="mt-4" label="Loading usage…" />}
        {usage.error && (
          <ErrorState
            className="mt-4"
            error={usage.error}
            title="Couldn't load usage"
            onRetry={usage.refetch}
          />
        )}
        {usage.data && !t && <EmptyState className="mt-4" title="No AI requests in this period" />}
        {t && (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Tile
                label="Requests"
                value={n(t.requests)}
                hint={`${n(t.succeeded)} succeeded · ${n(t.failed)} failed`}
              />
              <Tile
                label="Tokens"
                value={n(t.totalTokens)}
                hint={`${n(t.promptTokens)} in · ${n(t.completionTokens)} out`}
              />
              <Tile
                label="Cost"
                value={money(t.cost, t.costCurrency)}
                hint="Where the provider reports prices"
              />
              <Tile
                label="Latency"
                value={`${(t.avgLatencyMs / 1000).toFixed(1)} s`}
                hint={`slowest ${(t.maxLatencyMs / 1000).toFixed(1)} s`}
              />
              <Tile
                label="Helpful"
                value={n(usage.data.feedback.helpful)}
                hint={`${n(usage.data.feedback.notHelpful)} not helpful`}
              />
              <Tile
                label="Injection attempts"
                value={n(t.injectionSuspected)}
                hint="Flagged and ignored"
              />
              <Tile
                label="'Safe' claims removed"
                value={n(t.safetyClaimsRemoved)}
                hint="By the server's safety rules"
              />
            </div>
            <div className="mt-6 grid gap-6 lg:grid-cols-2">
              <div>
                <h3 className="font-semibold">By model</h3>
                <TableScroll label="Usage by model" className="mt-2">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-1.5">Model</th>
                      <th>Requests</th>
                      <th>Tokens</th>
                      <th>Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usage.data.byModel.map((m) => (
                      <tr key={`${m.model}-${m.costCurrency}`} className="border-t">
                        <td className="px-3 py-1.5">{m.model ?? "—"}</td>
                        <td>{n(m.requests)}</td>
                        <td>{n(m.totalTokens)}</td>
                        <td>{money(m.cost, m.costCurrency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </TableScroll>
              </div>
              <div>
                <h3 className="font-semibold">Errors</h3>
                {usage.data.errors.length === 0 ? (
                  <p className="mt-2 text-sm text-muted-foreground">None.</p>
                ) : (
                  <ul className="mt-2 space-y-1 text-sm">
                    {usage.data.errors.map((e) => (
                      <li key={e.code}>
                        <code>{e.code}</code>: {n(e.count)}
                      </li>
                    ))}
                  </ul>
                )}
                <h3 className="mt-4 font-semibold">Reported problems</h3>
                {usage.data.feedback.issues.length === 0 ? (
                  <p className="mt-2 text-sm text-muted-foreground">None.</p>
                ) : (
                  <ul className="mt-2 space-y-1 text-sm">
                    {usage.data.feedback.issues.map((i) => (
                      <li key={i.issue}>
                        {FEEDBACK_ISSUES[i.issue] ?? i.issue}: {n(i.count)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <details className="mt-6">
              <summary className="cursor-pointer font-semibold">By day</summary>
              <TableScroll label="Usage by day" className="mt-2">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-1.5">Day</th>
                    <th>Requests</th>
                    <th>Failed</th>
                    <th>Tokens</th>
                    <th>Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {usage.data.byDay.map((d) => (
                    <tr key={d.day} className="border-t">
                      <td className="px-3 py-1.5">{d.day}</td>
                      <td>{n(d.requests)}</td>
                      <td>{n(d.failed)}</td>
                      <td>{n(d.totalTokens)}</td>
                      <td>{money(d.cost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </TableScroll>
            </details>
          </>
        )}
      </section>

      <section aria-labelledby="ai-feedback-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="ai-feedback-heading" className="font-display text-3xl">
            User feedback
          </h2>
          <div>
            <label htmlFor={ids.rating} className="mr-2 text-sm">
              Show
            </label>
            <select
              id={ids.rating}
              value={rating}
              onChange={(e) => (setRating(e.target.value), setPage(1))}
              className="rounded-xl border bg-background p-2 text-sm"
            >
              <option value="not_helpful">Not helpful</option>
              <option value="helpful">Helpful</option>
              <option value="">All</option>
            </select>
          </div>
        </div>
        {feedback.isLoading && <LoadingState className="mt-4" label="Loading feedback…" />}
        {feedback.error && (
          <ErrorState
            className="mt-4"
            error={feedback.error}
            title="Couldn't load feedback"
            onRetry={feedback.refetch}
          />
        )}
        {feedback.data?.items.length === 0 && (
          <EmptyState className="mt-4" title="No feedback yet" />
        )}
        {feedback.data?.items.length > 0 && (
          <>
            <ul className="mt-4 space-y-3">
              {feedback.data.items.map((f) => (
                <li key={f.id} className="rounded-2xl border p-4 text-sm">
                  <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      {new Date(f.feedback.updatedAt).toLocaleString()} ·{" "}
                      {f.user?.displayName ?? "Guest"} · {MODES[f.mode]?.label ?? f.mode} ·{" "}
                      {f.answerLanguage} · {f.model} · {f.promptVersion}
                    </span>
                    <span
                      className={
                        f.feedback.rating === "helpful"
                          ? "text-secondary"
                          : "font-semibold text-destructive"
                      }
                    >
                      {f.feedback.rating === "helpful" ? "Helpful" : "Not helpful"}
                    </span>
                  </div>
                  <blockquote className="mt-2 whitespace-pre-wrap rounded-lg bg-muted p-3">
                    {f.text}
                  </blockquote>
                  {f.injectionSuspected && (
                    <p className="mt-1 text-xs text-destructive">Possible prompt injection</p>
                  )}
                  {f.feedback.issues.length > 0 && (
                    <p className="mt-2">
                      Problems: {f.feedback.issues.map((i) => FEEDBACK_ISSUES[i] ?? i).join(", ")}
                    </p>
                  )}
                  {f.feedback.comment && (
                    <p className="mt-1 italic">&ldquo;{f.feedback.comment}&rdquo;</p>
                  )}
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs font-semibold">
                      The AI&apos;s answer
                    </summary>
                    <p className="mt-2">{f.summary}</p>
                    <p className="mt-1">
                      Allergens:{" "}
                      {f.allergens
                        .map(
                          (a) =>
                            `${a.name} (${a.likelihood}, ${SOURCE_LABELS[a.source] ?? a.source})`,
                        )
                        .join("; ") || "none"}
                    </p>
                    <p className="mt-1">
                      Ingredients:{" "}
                      {f.detectedIngredients.map((i) => `${i.name} [${i.basis}]`).join(", ") ||
                        "none"}
                    </p>
                  </details>
                </li>
              ))}
            </ul>
            <Pagination meta={feedback.data.meta} onPageChange={setPage} />
          </>
        )}
      </section>
    </div>
  );
}
