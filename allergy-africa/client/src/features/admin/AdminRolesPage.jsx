import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { adminApi } from "@/api/services.js";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { AdminPageHeader } from "./ui/AdminUi.jsx";
import { pill } from "./ui/styles.js";

/**
 * /admin/roles: what each role may do and how many accounts hold it. Roles are assigned per account
 * (Users). The permission matrix is fixed in the server code, so a change to it is reviewed like any
 * other code change rather than toggled here.
 */
export function AdminRolesPage() {
  const roles = useQuery({ queryKey: ["admin-roles"], queryFn: adminApi.roles, meta: { private: true } });
  if (roles.isLoading) return <LoadingState label="Loading roles…" />;
  if (roles.error) return <ErrorState error={roles.error} onRetry={roles.refetch} />;
  const { roles: list, permissions } = roles.data;
  const groups = [...new Set(permissions.map((p) => p.group))];

  return (
    <div className="space-y-8">
      <title>Roles & permissions — Administration — AllergyAfrica</title>
      <AdminPageHeader
        title="Roles & permissions"
        description="Each account has one role. Change roles in Users: you can grant roles ranked below yours, and only super administrators grant administrator roles. Permissions per role are fixed in the server code and checked on every request."
      />
      <ul className="grid gap-3 md:grid-cols-2">
        {list.map((r) => (
          <li key={r.role} className="rounded-2xl border bg-card p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold">{r.label}</p>
                <p className="mt-1 text-sm text-muted-foreground">{r.description}</p>
              </div>
              <Link to={`/admin/users?role=${r.role}`} className="shrink-0 text-right text-sm underline">{r.members.toLocaleString()} {r.members === 1 ? "account" : "accounts"}</Link>
            </div>
            <p className="mt-2 flex flex-wrap gap-2 text-xs">
              <span className={pill("muted")}>{r.permissions.length} permissions</span>
              <span className={pill(r.assignable ? "good" : "muted")}>{r.assignable ? "You can grant this role" : "You can't grant this role"}</span>
            </p>
          </li>
        ))}
      </ul>

      <section aria-labelledby="matrix" className="space-y-3">
        <h2 id="matrix" className="font-display text-2xl">Permission matrix</h2>
        <div tabIndex={0} role="region" aria-label="Permission matrix (scrolls sideways)" className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full text-sm">
            <caption className="sr-only">Which roles have each permission</caption>
            <thead className="bg-muted text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="sticky left-0 bg-muted px-3 py-2 text-left">Permission</th>
                {list.map((r) => <th key={r.role} scope="col" className="px-2 py-2 text-center font-semibold">{r.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => [
                <tr key={g} className="border-t bg-muted/40"><th colSpan={list.length + 1} scope="colgroup" className="px-3 py-1.5 text-left text-xs uppercase tracking-wider text-muted-foreground">{g}</th></tr>,
                ...permissions.filter((p) => p.group === g).map((p) => (
                  <tr key={p.key} className="border-t">
                    <th scope="row" className="sticky left-0 bg-card px-3 py-2 text-left font-normal">
                      {p.label}
                      <span className="block font-mono text-[11px] text-muted-foreground">{p.key}</span>
                    </th>
                    {list.map((r) => (
                      <td key={r.role} className="px-2 py-2 text-center">
                        {r.permissions.includes(p.key) ? <span aria-label="Yes" className="font-bold text-secondary">✓</span> : <span aria-label="No" className="text-muted-foreground">·</span>}
                      </td>
                    ))}
                  </tr>
                )),
              ])}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
