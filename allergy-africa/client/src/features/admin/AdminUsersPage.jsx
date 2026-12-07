import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useSearchParams } from "react-router";
import { adminApi } from "@/api/services.js";
import { Avatar } from "@/components/common/Avatar.jsx";
import { EmptyState } from "@/components/common/EmptyState.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Pagination } from "@/components/common/Pagination.jsx";
import { SearchInput } from "@/components/common/SearchInput.jsx";
import { Field, FormError, inputClass, SubmitButton } from "@/components/form/Field.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { ROLE_LABELS } from "@/features/account/roleLabels.js";
import { useDebouncedValue } from "@/hooks/useDebouncedValue.js";
import { useLanguages } from "@/hooks/queries.js";
import { formatDate } from "@/lib/utils.js";
import { PersonalDataPanel } from "./PersonalDataPanel.jsx";
import { assignableRoles, canManage, ROLES } from "./roles.js";
import { AdminPageHeader, BulkBar } from "./ui/AdminUi.jsx";
import { ConfirmDialog } from "./ui/ConfirmDialog.jsx";
import { DateRange } from "./ui/DateRange.jsx";
import { ExportButton } from "./ui/ExportButton.jsx";
import { bulkMessage, useSelection } from "./ui/selection.js";
import { btn, btnDanger, btnPrimary, pill } from "./ui/styles.js";

const STATUS_TONE = { active: "good", suspended: "bad", deactivated: "muted", deleted: "muted" };
const STATUS_LABELS = { active: "Active", suspended: "Suspended", deactivated: "Deactivated", deleted: "Deleted" };
const SORTS = { newest: "Newest first", oldest: "Oldest first", last_login: "Last sign-in", name: "Name" };

/** /admin/users: find, create, suspend, restore and (super admins) delete accounts. Filters live in the URL. */
export function AdminUsersPage() {
  const { user: actor, can } = useAuth();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const get = (k) => params.get(k) ?? "";
  const set = (patch) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
        if (!("page" in patch)) next.delete("page");
        return next;
      },
      { replace: true },
    );
  const [q, setQ] = useState(get("q"));
  const search = useDebouncedValue(q.trim());
  const filters = { q: search || undefined, role: get("role") || undefined, status: get("status") || undefined, verified: get("verified") || undefined, from: get("from") || undefined, to: get("to") || undefined, sort: get("sort") || undefined };
  const page = Number(get("page")) || 1;
  const users = useQuery({ queryKey: ["admin-users", filters, page], queryFn: () => adminApi.users({ ...filters, page, limit: 20 }), placeholderData: keepPreviousData, meta: { private: true } });
  const sel = useSelection();
  const [creating, setCreating] = useState(false);
  const [bulk, setBulk] = useState(null); // "suspend" | "restore" | "revoke_sessions"
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-users"] });
  const bulkRun = useMutation({
    mutationFn: ({ action, reason }) => adminApi.bulkUsers({ ids: sel.ids, action, ...(reason ? { reason } : {}) }),
    onSuccess: () => {
      setBulk(null);
      sel.clear();
      refresh();
    },
  });
  const ids = { role: useId(), status: useId(), verified: useId(), sort: useId() };
  const manageable = (users.data?.items ?? []).filter((u) => canManage(actor, u) && u.status !== "deleted");

  return (
    <div>
      <title>Users — Administration — AllergyAfrica</title>
      <AdminPageHeader
        title="Users"
        description="Accounts and their status. You can manage accounts ranked below yours; every change is checked on the server and recorded in the audit log."
        actions={
          <>
            <ExportButton path="/admin/users/export.csv" query={filters} />
            <button type="button" className={btnPrimary} onClick={() => setCreating((c) => !c)} aria-expanded={creating}>
              {creating ? "Close" : "Create account"}
            </button>
          </>
        }
      />
      {creating && <CreateUser actor={actor} onCreated={refresh} />}

      <div className="rounded-2xl border bg-card p-4 shadow-sm grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:flex md:flex-wrap md:items-end [&>*:first-child]:min-[420px]:col-span-2 [&_select]:w-full md:[&_select]:w-auto">
        <SearchInput className="min-w-[220px] flex-1" size="sm" label="Search users" value={q} onChange={(v) => { setQ(v); set({ q: v.trim() }); }} placeholder="Search name or email…" />
        <Select id={ids.role} label="Role" value={get("role")} onChange={(v) => set({ role: v })} options={[["", "All roles"], ...ROLES.map((r) => [r, ROLE_LABELS[r]])]} />
        <Select id={ids.status} label="Status" value={get("status")} onChange={(v) => set({ status: v })} options={[["", "All (not deleted)"], ...Object.entries(STATUS_LABELS)]} />
        <Select id={ids.verified} label="Email" value={get("verified")} onChange={(v) => set({ verified: v })} options={[["", "Any"], ["true", "Confirmed"], ["false", "Not confirmed"]]} />
        <Select id={ids.sort} label="Sort" value={get("sort")} onChange={(v) => set({ sort: v })} options={Object.entries(SORTS).map(([k, v]) => [k === "newest" ? "" : k, v])} />
      </div>
      <div className="mt-3">
        <p className="mb-1 text-xs font-semibold text-muted-foreground">Joined</p>
        <DateRange from={filters.from} to={filters.to} onChange={(r) => set({ from: r.from, to: r.to })} />
      </div>

      <div className="mt-6" aria-busy={users.isFetching}>
        <BulkBar count={sel.size} onClear={sel.clear}>
          <button type="button" className={btnDanger} onClick={() => setBulk("suspend")}>Suspend</button>
          <button type="button" className={btn} onClick={() => setBulk("restore")}>Restore</button>
          <button type="button" className={btn} onClick={() => setBulk("revoke_sessions")}>Sign out everywhere</button>
        </BulkBar>
        {bulkRun.data && <p role="status" className="mb-3 text-sm">{bulkMessage(bulkRun.data)}</p>}
        {users.isLoading ? (
          <LoadingState variant="list" label="Loading users…" />
        ) : users.error ? (
          <ErrorState error={users.error} onRetry={users.refetch} />
        ) : users.data.items.length === 0 ? (
          <EmptyState title="No users match" />
        ) : (
          <>
            <label className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={manageable.length > 0 && manageable.every((u) => sel.has(u.id))} disabled={!manageable.length} onChange={(e) => sel.setAll(manageable.map((u) => u.id), e.target.checked)} />
              Select all on this page that you can manage ({manageable.length})
            </label>
            <ul className="space-y-3">
              {users.data.items.map((u) => <UserRow key={u.id} target={u} selected={sel.has(u.id)} onSelect={() => sel.toggle(u.id)} canDelete={can("user:delete")} />)}
            </ul>
            <Pagination meta={users.data.meta} onPageChange={(p) => set({ page: String(p) })} />
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(bulk)}
        title={{ suspend: `Suspend ${sel.size} accounts?`, restore: `Restore ${sel.size} accounts?`, revoke_sessions: `Sign ${sel.size} accounts out everywhere?` }[bulk] ?? ""}
        tone={bulk === "suspend" ? "danger" : "default"}
        confirmLabel={{ suspend: "Suspend", restore: "Restore", revoke_sessions: "Sign out" }[bulk]}
        reason={bulk === "suspend" ? { label: "Reason (shown to other admins)", min: 1 } : undefined}
        busy={bulkRun.isPending}
        error={bulkRun.error}
        onCancel={() => setBulk(null)}
        onConfirm={(reason) => bulkRun.mutate({ action: bulk, reason })}
      >
        <p>Each account is checked separately: accounts you can&apos;t manage are skipped and listed afterwards.</p>
        {bulk === "suspend" && <p>Suspended accounts are signed out at once and can&apos;t sign in until restored.</p>}
      </ConfirmDialog>
    </div>
  );
}

function Select({ id, label, value, onChange, options }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-semibold text-muted-foreground">{label}</label>
      <select id={id} className={`${inputClass} py-1.5`} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
}

function CreateUser({ actor, onCreated }) {
  const [f, setF] = useState({ email: "", displayName: "", role: "user", preferredLanguage: "en" });
  const languages = useLanguages();
  const create = useMutation({
    mutationFn: () => adminApi.createUser(f),
    onSuccess: () => {
      setF({ email: "", displayName: "", role: "user", preferredLanguage: f.preferredLanguage });
      onCreated();
    },
  });
  const errors = create.error?.fieldErrors?.() ?? {};
  return (
    <form
      className="mb-6 rounded-2xl border bg-card p-5"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate();
      }}
    >
      <h2 className="font-display text-xl">Create an account</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        The person gets an email with a link to choose their own password (valid 72 hours). No password is set or shown here. You can give roles ranked below yours{actor.role === "super_admin" ? ", including administrators" : ""}.
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Email" error={errors.email}>
          <input type="email" required className={inputClass} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        </Field>
        <Field label="Name" error={errors.displayName}>
          <input required minLength={2} maxLength={60} className={inputClass} value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} />
        </Field>
        <Field label="Role" error={errors.role}>
          <select className={inputClass} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
            {assignableRoles(actor).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
        </Field>
        <Field label="Preferred language">
          <select className={inputClass} value={f.preferredLanguage} onChange={(e) => setF({ ...f, preferredLanguage: e.target.value })}>
            {(languages.data ?? [{ code: "en", name: "English" }]).map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
          </select>
        </Field>
      </div>
      <FormError error={create.error && !Object.keys(errors).length ? create.error : null} />
      <div className="mt-4 flex items-center gap-3">
        <SubmitButton busy={create.isPending} busyLabel="Creating…">Create and send invitation</SubmitButton>
        {create.isSuccess && <span role="status" className="text-sm">Account created. Invitation sent to {create.data.email}.</span>}
      </div>
    </form>
  );
}

function UserRow({ target, selected, onSelect, canDelete }) {
  const { user: actor } = useAuth();
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-users"] });
  const [dialog, setDialog] = useState(null); // { kind: "suspend" | "role" | "revoke" | "delete", role? }
  const [viewingData, setViewingData] = useState(false);
  const manageable = canManage(actor, target) && target.status !== "deleted";
  const roleSelectId = useId();
  const close = () => setDialog(null);

  const setRole = useMutation({ mutationFn: (role) => adminApi.setRole(target.id, role), onSuccess: () => { close(); refresh(); } });
  const setStatus = useMutation({ mutationFn: (body) => adminApi.setStatus(target.id, body), onSuccess: () => { close(); refresh(); } });
  const revoke = useMutation({ mutationFn: () => adminApi.revokeSessions(target.id), onSuccess: close });
  const invite = useMutation({ mutationFn: () => adminApi.resendInvite(target.id) });
  const remove = useMutation({ mutationFn: (reason) => adminApi.deleteUser(target.id, { confirmEmail: target.email, reason }), onSuccess: () => { close(); refresh(); } });
  const error = setStatus.error && !dialog ? setStatus.error : invite.error;

  return (
    <li className="rounded-2xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-4">
        <input type="checkbox" aria-label={`Select ${target.displayName}`} checked={selected} disabled={!manageable} onChange={onSelect} />
        <Avatar user={target} size="md" />
        <div className="min-w-[200px] flex-1">
          <p className="font-semibold">
            {target.displayName} {actor.id === target.id && <span className="text-xs text-muted-foreground">(you)</span>}
          </p>
          <p className="break-all text-sm text-muted-foreground">{target.email}</p>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs">
            <span className={pill(STATUS_TONE[target.status])}>{STATUS_LABELS[target.status] ?? target.status}</span>
            <span className={pill("muted")}>{target.emailVerified ? "Email confirmed" : "Email not confirmed"}</span>
            {target.createdByStaff && !target.lastLoginAt && target.status === "active" && <span className={pill("info")}>Invited, not signed in yet</span>}
            <span className="text-muted-foreground">Joined {formatDate(target.createdAt)}{target.lastLoginAt && ` · last sign-in ${formatDate(target.lastLoginAt)}`}</span>
          </p>
          {target.statusReason && target.status !== "active" && <p className="mt-1 text-xs text-muted-foreground">Reason: {target.statusReason}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={roleSelectId} className="sr-only">Role for {target.displayName}</label>
          <select id={roleSelectId} className={`${inputClass} w-auto py-1.5 text-sm`} value={target.role} disabled={!manageable || setRole.isPending} onChange={(e) => setDialog({ kind: "role", role: e.target.value })}>
            {(manageable ? assignableRoles(actor) : [target.role]).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
          {manageable && target.status === "active" && <button type="button" onClick={() => setDialog({ kind: "suspend" })} className={btnDanger}>Suspend</button>}
          {manageable && ["suspended", "deactivated"].includes(target.status) && (
            <button type="button" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ status: "active" })} className={btn}>
              {target.status === "suspended" ? "Restore" : "Restore account"}
            </button>
          )}
          {manageable && <button type="button" onClick={() => setDialog({ kind: "revoke" })} className={btn}>{revoke.isSuccess ? `Signed out (${revoke.data.revoked})` : "Sign out everywhere"}</button>}
          {manageable && target.createdByStaff && !target.lastLoginAt && (
            <button type="button" disabled={invite.isPending} onClick={() => invite.mutate()} className={btn}>{invite.isSuccess ? "Invitation sent" : "Resend invitation"}</button>
          )}
          {manageable && !viewingData && <button type="button" onClick={() => setViewingData(true)} className={btn}>Personal data</button>}
          {manageable && canDelete && <button type="button" onClick={() => setDialog({ kind: "delete" })} className={btnDanger}>Delete</button>}
        </div>
      </div>
      {viewingData && <PersonalDataPanel target={target} onClose={() => setViewingData(false)} />}
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error.message}</p>}

      <ConfirmDialog
        open={dialog?.kind === "suspend"}
        title={`Suspend ${target.displayName}?`}
        tone="danger"
        confirmLabel="Suspend"
        reason={{ label: "Reason (shown to other admins)", min: 1 }}
        busy={setStatus.isPending}
        error={setStatus.error}
        onCancel={close}
        onConfirm={(reason) => setStatus.mutate({ status: "suspended", reason })}
      >
        <p>They are signed out on every device at once and can&apos;t sign in until restored.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog?.kind === "role"}
        title={`Change ${target.displayName}'s role?`}
        confirmLabel="Change role"
        busy={setRole.isPending}
        error={setRole.error}
        onCancel={close}
        onConfirm={() => setRole.mutate(dialog.role)}
      >
        <p>
          From <b>{ROLE_LABELS[target.role]}</b> to <b>{ROLE_LABELS[dialog?.role]}</b>. Their current sign-in stops working so the new permissions apply at once.
        </p>
      </ConfirmDialog>
      <ConfirmDialog open={dialog?.kind === "revoke"} title={`Sign ${target.displayName} out everywhere?`} confirmLabel="Sign out" busy={revoke.isPending} error={revoke.error} onCancel={close} onConfirm={() => revoke.mutate()}>
        <p>Every session ends. They can sign in again with their password.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog?.kind === "delete"}
        title={`Delete ${target.displayName}'s account?`}
        tone="danger"
        confirmLabel="Delete permanently"
        reason={{ label: "Reason (kept in the audit log)", min: 5 }}
        typeToConfirm={target.email}
        busy={remove.isPending}
        error={remove.error}
        onCancel={close}
        onConfirm={(reason) => remove.mutate(reason)}
      >
        <p>This can&apos;t be undone. Their name, email, profile, allergy profile, saved items, AI checks and notifications are erased and they can no longer sign in.</p>
        <p>Their community posts stay, shown as &ldquo;Deleted member&rdquo;. Business listings must be removed first.</p>
      </ConfirmDialog>
    </li>
  );
}
