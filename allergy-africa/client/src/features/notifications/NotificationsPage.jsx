import { buttonClass } from "@/components/common/button.js";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { notificationsApi } from "@/api/services.js";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { describeNotification, notificationLink } from "@/features/community/constants.js";
import { cn } from "@/lib/utils.js";
import { NotificationPreferences } from "./NotificationPreferences.jsx";

const formatDateTime = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** /notifications: community notifications, newest first. */
export function NotificationsPage() {
  const qc = useQueryClient();
  const [unread, setUnread] = useState(false);
  const [page, setPage] = useState(1);
  const filters = { unread: unread || undefined, page, limit: 20 };
  const list = useQuery({ queryKey: ["notifications", "list", filters], queryFn: () => notificationsApi.list(filters), placeholderData: keepPreviousData, meta: { private: true } });
  const refresh = () => qc.invalidateQueries({ queryKey: ["notifications"] });
  const markRead = useMutation({ mutationFn: notificationsApi.markRead, onSuccess: refresh });
  const remove = useMutation({ mutationFn: notificationsApi.remove, onSuccess: refresh });
  const unreadCount = list.data?.meta.unread ?? 0;

  return (
    <>
      <title>Notifications — AllergyAfrica</title>
      <PageHeader title="Notifications" subtitle="Answers, comments and helpful votes on your posts, and decisions by our moderators." />
      <section className="mx-auto grid max-w-5xl gap-8 px-6 py-10 lg:grid-cols-[1fr_18rem]">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={unread} onChange={(e) => { setUnread(e.target.checked); setPage(1); }} />
              Unread only
            </label>
            <button type="button" className={buttonClass({ variant: "outline", size: "sm" })} disabled={!unreadCount || markRead.isPending} onClick={() => markRead.mutate({ all: true })}>
              Mark all as read{unreadCount ? ` (${unreadCount})` : ""}
            </button>
          </div>
          <div className="mt-4" aria-busy={list.isFetching}>
            {list.isLoading ? (
              <LoadingState variant="list" label="Loading notifications…" />
            ) : list.error ? (
              <ErrorState error={list.error} onRetry={list.refetch} />
            ) : list.data.items.length === 0 ? (
              <EmptyState title={unread ? "No unread notifications" : "No notifications yet"}>
                <Link className="underline" to="/community">Visit the community</Link>
              </EmptyState>
            ) : (
              <ul className="divide-y rounded-2xl border bg-card" aria-label="Notifications">
                {list.data.items.map((n) => {
                  const to = notificationLink(n);
                  const text = describeNotification(n);
                  return (
                    <li key={n.id} className={cn("flex flex-wrap items-start gap-3 p-4", !n.read && "bg-accent/20")}>
                      <span aria-hidden className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-primary")} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm">
                          {!n.read && <span className="sr-only">Unread: </span>}
                          {to ? (
                            <Link className="font-semibold hover:underline" to={to} onClick={() => !n.read && markRead.mutate({ ids: [n.id] })}>{text}</Link>
                          ) : (
                            <span className="font-semibold">{text}</span>
                          )}
                        </p>
                        {n.type === "announcement" ? (
                          n.data?.body && <p className="mt-0.5 whitespace-pre-line text-sm text-muted-foreground">{n.data.body}</p>
                        ) : (
                          n.text && <p className="mt-0.5 truncate text-sm text-muted-foreground">{n.text}</p>
                        )}
                        {n.data?.reason && <p className="mt-0.5 text-xs text-muted-foreground">Moderator&apos;s note: {n.data.reason}</p>}
                        <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(n.updatedAt ?? n.createdAt)}</p>
                      </div>
                      <div className="flex gap-3 text-xs">
                        {!n.read && <button type="button" className="font-semibold text-primary-ink" onClick={() => markRead.mutate({ ids: [n.id] })}>Mark read</button>}
                        <button type="button" className="text-muted-foreground hover:text-destructive" onClick={() => remove.mutate(n.id)} aria-label={`Delete notification: ${text}`}>Delete</button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <Pagination meta={list.data?.meta} onPageChange={setPage} />
          </div>
        </div>
        <aside>
          <NotificationPreferences />
        </aside>
      </section>
    </>
  );
}
