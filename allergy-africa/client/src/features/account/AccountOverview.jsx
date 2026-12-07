import { Link, useSearchParams } from "react-router";
import { AllergenChip } from "@/components/common/AllergenChip.jsx";
import { Avatar } from "@/components/common/Avatar.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { Skeleton } from "@/components/common/LoadingState.jsx";
import { Notice } from "@/components/common/Notice.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { STATUS_LABELS } from "@/features/community/constants.js";
import { useDashboard } from "@/features/personal/hooks.js";
import { useAllergens, useLanguages } from "@/hooks/queries.js";
import { formatDate } from "@/lib/utils.js";
import { Panel } from "./AccountLayout.jsx";
import { ROLE_LABELS } from "./roleLabels.js";

function Stat({ to, label, value }) {
  return (
    <Link to={to} className="block rounded-2xl border bg-card p-4 shadow-sm transition hover:border-foreground/40 hover:shadow-md">
      <span className="block text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</span>
      <span className="mt-1 block font-display text-3xl">{value ?? "…"}</span>
    </Link>
  );
}

/** /account: the member's personal dashboard. */
export function AccountOverview() {
  const { user, can } = useAuth();
  const [params] = useSearchParams();
  const allergens = useAllergens();
  const languages = useLanguages();
  const dash = useDashboard();
  const d = dash.data;
  const names = Object.fromEntries((allergens.data ?? []).map((a) => [a.slug, a.name]));
  const language = languages.data?.find((l) => l.code === user.preferredLanguage)?.name ?? user.preferredLanguage;

  return (
    <div className="space-y-6">
      <title>Your dashboard — AllergyAfrica</title>
      {params.get("welcome") && (
        <Notice tone="info" role="status">
          Welcome to Allergy Africa, {user.displayName}! Your account is ready.
        </Notice>
      )}
      <Panel title="Your dashboard">
        <div className="flex flex-wrap items-center gap-5">
          <Avatar user={user} size="lg" />
          <div>
            <p className="font-display text-3xl">{user.displayName}</p>
            <p className="text-sm text-muted-foreground">{user.email}</p>
            <p className="mt-2 flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-muted px-3 py-1 font-semibold">{ROLE_LABELS[user.role] ?? user.role}</span>
              <span className={`rounded-full px-3 py-1 font-semibold ${user.emailVerified ? "bg-secondary/15 text-secondary" : "bg-accent text-accent-foreground"}`}>
                {user.emailVerified ? "Email confirmed" : "Email not confirmed"}
              </span>
              {user.createdAt && <span className="rounded-full bg-muted px-3 py-1">Member since {formatDate(user.createdAt)}</span>}
            </p>
          </div>
        </div>
        <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="font-semibold">Preferred language</dt>
            <dd className="text-muted-foreground">{language}</dd>
          </div>
          <div>
            <dt className="font-semibold">Where you are</dt>
            <dd className="text-muted-foreground">{[user.region, d?.profile.country?.name].filter(Boolean).join(", ") || "Not set"}</dd>
          </div>
          <div>
            <dt className="font-semibold">Allergy profile</dt>
            <dd className="mt-1 flex flex-wrap gap-1.5">
              {user.allergenProfile.length ? user.allergenProfile.map((s) => <AllergenChip key={s} name={names[s] ?? s} highlight />) : <span className="text-muted-foreground">None saved</span>}
            </dd>
          </div>
        </dl>
        <div className="mt-6 flex flex-wrap gap-4 text-sm font-semibold">
          <Link to="/account/profile" className="text-primary-ink underline">Edit profile</Link>
          <Link to="/account/allergies" className="text-primary-ink underline">Edit allergy profile</Link>
        </div>
        {user.allergenProfile.length > 0 && (
          <p className="mt-3 text-xs text-muted-foreground">Your allergy profile is what you told us. We use it to highlight matches; it is not a diagnosis, and we never add to it from your searches or checks.</p>
        )}
      </Panel>

      {user.allergenProfile.length === 0 && (
        <Notice tone="info">
          <b>Add the allergens you avoid.</b> We highlight them on dish pages and compare AI checks with them on our server.{" "}
          <Link to="/account/allergies" className="font-semibold underline">Set up your allergy profile</Link>
        </Notice>
      )}

      {dash.isLoading ? (
        <div role="status" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          <span className="sr-only">Loading your dashboard…</span>
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} aria-hidden="true" className="rounded-2xl border bg-card p-4">
              <Skeleton className="w-2/3" />
              <Skeleton className="mt-3 h-7 w-10" />
            </div>
          ))}
        </div>
      ) : dash.error ? (
        <ErrorState error={dash.error} onRetry={dash.refetch} />
      ) : (
        <>
          <section aria-label="Your activity" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            <Stat to="/account/saved?type=dish" label="Saved dishes" value={d.saved.dish} />
            <Stat to="/account/saved?type=ingredient" label="Saved ingredients" value={d.saved.ingredient} />
            <Stat to="/account/saved?type=vendor" label="Favourite vendors" value={d.saved.vendor} />
            <Stat to="/account/ai-history" label="AI checks" value={d.aiChecks} />
            <Stat to="/account/community" label="Your questions" value={d.community.questions} />
            <Stat to="/account/community" label="Your answers" value={d.community.answers} />
            <Stat to="/account/community?view=saved" label="Saved discussions" value={d.community.savedDiscussions} />
            <Stat to="/notifications" label="Unread notifications" value={d.unreadNotifications} />
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Recent AI checks">
              {d.recentChecks.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No saved checks. <Link to="/checker" className="font-semibold underline">Check a dish</Link>
                </p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {d.recentChecks.map((c) => (
                    <li key={c.id}>
                      <Link to={`/account/ai-history/${c.id}`} className="font-semibold hover:underline">{c.identifiedDish || c.text}</Link>
                      <span className="block text-xs text-muted-foreground">{formatDate(c.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title="Your recent questions">
              {d.recentQuestions.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  None yet. <Link to="/community/ask" className="font-semibold underline">Ask the community</Link>
                </p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {d.recentQuestions.map((q) => (
                    <li key={q.id}>
                      <Link to={`/community/questions/${q.id}`} className="font-semibold hover:underline">{q.title}</Link>
                      <span className="block text-xs text-muted-foreground">
                        {q.answerCount} {q.answerCount === 1 ? "answer" : "answers"}
                        {q.status !== "published" && ` · ${STATUS_LABELS[q.status] ?? q.status}`} · {formatDate(q.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <QuickLink to="/vendor-dashboard" title="Vendor dashboard" text="Register your business, update dishes and allergen information, reply to feedback." />
        {can("user:manage") && <QuickLink to="/admin/users" title="Administration" text="Manage users, roles and the audit log." />}
        {can("content:write") && <QuickLink to="/admin/content" title="Food knowledge" text="Edit dishes, ingredients, allergens and articles; record expert review." />}
      </div>
    </div>
  );
}

function QuickLink({ to, title, text }) {
  return (
    <Link to={to} className="block rounded-2xl border bg-card p-5 shadow-sm transition hover:border-foreground/40 hover:shadow-md">
      <p className="font-semibold">{title} →</p>
      <p className="mt-1 text-sm text-muted-foreground">{text}</p>
    </Link>
  );
}
