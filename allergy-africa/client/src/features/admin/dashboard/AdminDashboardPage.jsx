import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { adminApi } from "@/api/services.js";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { AdminPageHeader } from "@/features/admin/ui/AdminUi.jsx";
import { DateRange } from "@/features/admin/ui/DateRange.jsx";
import { daysAgo, today } from "@/features/admin/ui/dates.js";
import { ExportButton } from "@/features/admin/ui/ExportButton.jsx";
import { formatDateTime } from "@/lib/utils.js";
import { DailyChart } from "./DailyChart.jsx";

const num = (v) => (v ?? 0).toLocaleString();
const money = (v, cur) => `${(v ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}${cur ? ` ${cur}` : ""}`;

function Stat({ label, value, detail, to, tone }) {
  const body = (
    <>
      <span className="block text-xs uppercase tracking-wider text-muted-foreground">{label}</span>
      <span className={`block font-display text-3xl tabular-nums ${tone === "attention" ? "text-primary" : ""}`}>{value}</span>
      {detail && <span className="mt-0.5 block text-xs text-muted-foreground">{detail}</span>}
    </>
  );
  const cls = "block rounded-2xl border bg-card p-4 transition";
  return to ? <Link to={to} className={`${cls} hover:border-foreground`}>{body}</Link> : <div className={cls}>{body}</div>;
}

function Section({ title, children }) {
  return (
    <section aria-label={title} className="space-y-3">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{title}</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">{children}</div>
    </section>
  );
}

const METRICS = {
  registrations: "New registrations",
  aiAnalyses: "AI analyses",
  aiCost: "AI cost",
  questions: "Community questions",
  answers: "Community answers",
  communityReports: "Community reports",
  vendorRegistrations: "Vendor registrations",
  vendorReports: "Vendor reports",
  feedback: "User feedback",
};

/** /admin: live figures from the database for the sections this account can see. */
export function AdminDashboardPage() {
  const { can } = useAuth();
  const [range, setRange] = useState({ from: daysAgo(29), to: today() });
  const dash = useQuery({ queryKey: ["admin-dashboard", range], queryFn: () => adminApi.dashboard(range), placeholderData: keepPreviousData, meta: { private: true } });
  const d = dash.data;
  const [metric, setMetric] = useState(null);
  const metrics = d?.series.metrics ?? [];
  const shown = metric && metrics.includes(metric) ? metric : metrics[0];
  const rangeLabel = d ? `${d.range.from} to ${d.range.to}` : "";

  return (
    <div className="space-y-8">
      <title>Dashboard — Administration — AllergyAfrica</title>
      <AdminPageHeader
        title="Dashboard"
        description="Live figures counted from the database. Periods are UTC days; totals are for everything stored now."
        actions={can("analytics:view") && <ExportButton path="/admin/dashboard/report.csv" query={range} label="Daily report (CSV)" />}
      />
      <DateRange from={range.from} to={range.to} allowEmpty={false} onChange={(r) => r.from && r.to && setRange(r)} />

      {dash.isLoading ? (
        <LoadingState label="Counting…" />
      ) : dash.error ? (
        <ErrorState error={dash.error} onRetry={dash.refetch} />
      ) : (
        <div className="space-y-8" aria-busy={dash.isFetching}>
          <p className="text-xs text-muted-foreground">Period {rangeLabel} · updated {formatDateTime(d.generatedAt)}</p>

          {d.users && (
            <Section title="Users">
              <Stat label="Registered users" value={num(d.users.total)} detail={`${num(d.users.verified)} confirmed email`} to="/admin/users" />
              <Stat label="Active users" value={num(d.users.active)} detail={`Signed in or used the site in the last ${d.users.activeWindowDays} days`} />
              <Stat label="New registrations" value={num(d.users.newInRange)} detail="In this period" to={`/admin/users?from=${d.range.from}&to=${d.range.to}`} />
              <Stat label="Suspended" value={num(d.users.byStatus.suspended)} detail={`${num(d.users.byStatus.deactivated)} deactivated`} to="/admin/users?status=suspended" />
            </Section>
          )}

          {d.content && (
            <Section title="Food knowledge">
              <Stat label="Dishes" value={num(d.content.dishes.total)} detail={`${num(d.content.dishes.published)} published · ${num(d.content.dishes.byVerification?.verified)} expert-verified`} to="/admin/content/dishes" />
              <Stat label="Ingredients" value={num(d.content.ingredients.total)} detail={`${num(d.content.ingredients.published)} published · ${num(d.content.ingredients.byVerification?.verified)} expert-verified`} to="/admin/content/ingredients" />
              <Stat label="Allergens" value={num(d.content.allergens.total)} detail={`${num(d.content.allergens.published)} published`} to="/admin/content/allergens" />
              <Stat label="Educational articles" value={num(d.content.articles.total)} detail={`${num(d.content.articles.published)} published`} to="/admin/content/articles" />
            </Section>
          )}

          {d.ai && (
            <Section title="AI checker">
              <Stat label="AI analyses" value={num(d.ai.analyses.inRange)} detail={`In this period · ${num(d.ai.analyses.stored)} stored now`} to="/admin/ai/analyses" />
              <Stat label="AI requests" value={num(d.ai.usage.requests)} detail={`${num(d.ai.usage.failed)} failed · ${num(d.ai.usage.totalTokens)} tokens`} to="/admin/ai" />
              <Stat label="AI cost" value={money(d.ai.usage.cost, d.ai.usage.costCurrency)} detail={d.ai.usage.costCurrency ? "In this period" : "No priced requests in this period"} to="/admin/ai" />
              <Stat label="Answer feedback" value={`${num(d.ai.feedback.helpful)} / ${num(d.ai.feedback.notHelpful)}`} detail="Helpful / not helpful" to="/admin/ai" />
            </Section>
          )}

          {d.vendors && (
            <Section title="Vendors">
              <Stat label="Vendors" value={num(d.vendors.total)} detail={`${num(d.vendors.approved)} listed publicly`} to="/admin/vendors?queue=all" />
              <Stat label="Verified vendors" value={num(d.vendors.verified)} detail="Business identity checked (not an allergen-safety label)" />
              <Stat label="Pending approvals" value={num(d.vendors.pendingApproval)} detail={`${num(d.vendors.identityPending)} identity requests`} to="/admin/vendors?queue=pending" tone={d.vendors.pendingApproval ? "attention" : undefined} />
              <Stat label="New vendors" value={num(d.vendors.newInRange)} detail="Registered in this period" />
            </Section>
          )}

          {(d.community || d.reports || d.feedback) && (
            <Section title="Community and reports">
              {d.community && <Stat label="Community questions" value={num(d.community.questions.total)} detail={`${num(d.community.questions.inRange)} in this period · ${num(d.community.answers.published)} answers`} to="/community" />}
              {d.community && <Stat label="Awaiting approval" value={num(d.community.awaitingApproval)} detail="Held questions, answers and comments" to="/admin/community" tone={d.community.awaitingApproval ? "attention" : undefined} />}
              {d.reports && <Stat label="Reported content" value={num(d.reports.open)} detail={`Open · ${num(d.reports.highPriority)} high priority`} to="/admin/reports" tone={d.reports.highPriority ? "attention" : undefined} />}
              {d.feedback && <Stat label="User feedback" value={num(d.feedback.new)} detail={`New · ${num(d.feedback.inRange)} received in this period`} to="/admin/feedback" />}
            </Section>
          )}

          {d.translations && (
            <Section title="Translation verification">
              <Stat label="Translations" value={num(d.translations.total)} detail={`${num(d.translations.languages)} languages · phrases, dish and ingredient names`} to="/admin/languages" />
              <Stat label="Approved by a reviewer" value={num(d.translations.byStatus.approved)} detail={`${num(d.translations.nativeSpeakerVerified)} checked by a native speaker`} />
              <Stat label="Awaiting review" value={num(d.translations.byStatus.unreviewed)} detail={`${num(d.translations.byStatus.needs_revision)} need revision`} to="/admin/languages" tone={d.translations.byStatus.unreviewed ? "attention" : undefined} />
              <Stat label="Rejected" value={num(d.translations.byStatus.rejected)} detail="Hidden from the hub and the AI checker" />
            </Section>
          )}

          {metrics.length > 0 && (
            <section aria-label="Daily activity" className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="mr-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Daily activity</h2>
                {metrics.map((m) => (
                  <button key={m} type="button" aria-pressed={shown === m} onClick={() => setMetric(m)} className={`rounded-full border px-3 py-1 text-xs ${shown === m ? "border-foreground bg-foreground text-background" : ""}`}>
                    {METRICS[m] ?? m}
                  </button>
                ))}
              </div>
              <DailyChart key={shown} title={METRICS[shown]} days={d.series.days} metric={shown} format={shown === "aiCost" ? (v) => money(v, d.ai?.usage.costCurrency) : undefined} />
            </section>
          )}
        </div>
      )}
    </div>
  );
}
