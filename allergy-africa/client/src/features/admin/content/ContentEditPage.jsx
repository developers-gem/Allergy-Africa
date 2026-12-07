import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { contentAdminApi } from "@/api/services.js";
import { ConfirmButton } from "@/components/common/ConfirmButton.jsx";
import { ErrorState } from "@/components/common/ErrorState.jsx";
import { LoadingState } from "@/components/common/LoadingState.jsx";
import { Notice } from "@/components/common/Notice.jsx";
import { SubmitButton } from "@/components/form/Field.jsx";
import { useAuth } from "@/context/AuthContext.jsx";
import { useReference } from "@/hooks/queries.js";
import { NotFoundPage } from "@/pages/NotFoundPage.jsx";
import { CONTENT_TYPES } from "./contentTypes.js";
import { FieldControl } from "./FieldControl.jsx";
import { groupErrors, toFormState, toPayload } from "./form.js";
import { ComputedAllergensPanel, DishImagesPanel, StatusPanel, VerificationPanel } from "./RecordPanels.jsx";

export function ContentEditPage() {
  const { type, id } = useParams();
  const config = CONTENT_TYPES[type];
  const isNew = id === "new";
  const record = useQuery({ queryKey: ["admin-content-record", type, id], queryFn: () => contentAdminApi.get(type, id), enabled: Boolean(config) && !isNew, meta: { private: true } });
  const reference = useReference();

  if (!config) return <NotFoundPage />;
  if (record.error?.status === 404) return <NotFoundPage title={`${config.label} not found`} />;
  if ((!isNew && record.isLoading) || reference.isLoading) return <LoadingState label="Loading…" />;
  if (record.error || reference.error) return <ErrorState error={record.error ?? reference.error} onRetry={() => (record.error ? record.refetch() : reference.refetch())} />;
  return <Editor key={id} type={type} config={config} record={isNew ? null : record.data} reference={reference.data} onReload={record.refetch} />;
}

function Editor({ type, config, record, reference, onReload }) {
  const { can } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [values, setValues] = useState(() => toFormState(config.fields, record));
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const errors = groupErrors(error);
  const title = record?.[config.titleField];

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const body = toPayload(config.fields, values);
      if (record) {
        const updated = await contentAdminApi.update(type, record.id, { ...body, version: record.version });
        qc.setQueryData(["admin-content-record", type, record.id], updated);
        setValues(toFormState(config.fields, updated)); // server-normalised values (slug, regions…)
        setSaved(true);
      } else {
        const created = await contentAdminApi.create(type, body);
        navigate(`/admin/content/${type}/${created.id}`, { replace: true });
      }
      qc.invalidateQueries({ queryKey: ["admin-content", type] });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const reload = async () => {
    const fresh = await onReload();
    if (fresh.data) setValues(toFormState(config.fields, fresh.data));
    setError(null);
  };

  const remove = async () => {
    await contentAdminApi.remove(type, record.id);
    qc.invalidateQueries({ queryKey: ["admin-content", type] });
    navigate(`/admin/content/${type}`, { replace: true });
  };

  return (
    <div>
      <title>{`${title ?? `New ${config.label.toLowerCase()}`} — Content — AllergyAfrica`}</title>
      <Link to={`/admin/content/${type}`} className="text-sm font-semibold text-primary-ink">← {config.plural}</Link>
      <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-3xl">{title ?? `New ${config.label.toLowerCase()}`}</h2>
        {record?.status === "published" && config.publicPath && (
          <Link to={config.publicPath(record)} className="text-sm font-semibold text-primary-ink underline">View public page</Link>
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
        <form onSubmit={submit} noValidate className="min-w-0 space-y-6">
          {!record && <Notice>New records start as unverified drafts. Publish them from the status panel once saved.</Notice>}
          {record?.verification.status === "verified" && <Notice tone="warning">This record is verified. Saving changes sends it back for expert review.</Notice>}
          {config.fields.map((field) => (
            <FieldControl key={field.name} field={field} value={values[field.name]} reference={reference} errors={errors[field.name]} onChange={(v) => setValues((s) => ({ ...s, [field.name]: v }))} />
          ))}
          {error && (
            <div role="alert" className="text-sm text-destructive">
              {error.code === "VERSION_CONFLICT" ? (
                <>
                  {error.message}{" "}
                  <button type="button" className="font-semibold underline" onClick={reload}>Reload (discards your unsaved changes)</button>
                </>
              ) : error.details?.length ? (
                "Please fix the highlighted fields."
              ) : (
                error.message
              )}
            </div>
          )}
          {saved && <p role="status" className="text-sm text-secondary">Saved.</p>}
          <div className="flex items-center justify-between gap-4">
            <SubmitButton busy={busy} busyLabel="Saving…">{record ? "Save changes" : `Create ${config.label.toLowerCase()}`}</SubmitButton>
            {record && can("content:delete") && (
              <ConfirmButton onConfirm={remove} className="text-sm text-destructive" title="Delete this record permanently?" confirmLabel="Delete permanently">Delete</ConfirmButton>
            )}
          </div>
        </form>

        {record && (
          <aside className="space-y-4" aria-label="Record status">
            <StatusPanel type={type} record={record} />
            <VerificationPanel type={type} record={record} />
            {type === "dishes" && <ComputedAllergensPanel record={record} />}
            {type === "dishes" && <DishImagesPanel record={record} />}
          </aside>
        )}
      </div>
    </div>
  );
}
