import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { SignIn, useUser } from "@/components/auth";
import { ALLERGENS, type Allergen } from "@/data/dishes";

export const Route = createFileRoute("/vendors")({
  head: () => ({
    meta: [
      { title: "Vendor directory — AllergyAfrica" },
      { name: "description", content: "Community-listed African restaurants, markets and home cooks with their dishes and allergen notes." },
      { property: "og:title", content: "Vendor directory — AllergyAfrica" },
      { property: "og:description", content: "Find African restaurants, markets and cooks with dish-by-dish allergen notes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: VendorsPage,
});

type Kind = "restaurant" | "market" | "cook";
const KINDS: { v: Kind; label: string }[] = [
  { v: "restaurant", label: "Restaurant" }, { v: "market", label: "Market" }, { v: "cook", label: "Home cook" },
];

const vendorsQuery = {
  queryKey: ["vendors"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("vendors")
      .select("id, owner_id, name, kind, city, country, contact, description, created_at, vendor_dishes(id, name, allergens, notes)")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return data;
  },
};

function VendorsPage() {
  const user = useUser();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery(vendorsQuery);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Kind | "all">("all");
  const [avoid, setAvoid] = useState<Allergen[]>([]);
  const [showForm, setShowForm] = useState(false);

  const list = useMemo(() => {
    const s = q.toLowerCase();
    return (data ?? []).filter((v) =>
      (kind === "all" || v.kind === kind) &&
      (!s || [v.name, v.city, v.country, v.description ?? "", ...v.vendor_dishes.map((d) => d.name)].join(" ").toLowerCase().includes(s)),
    );
  }, [data, q, kind]);

  const remove = async (id: string) => {
    if (!confirm("Delete this listing?")) return;
    await supabase.from("vendors").delete().eq("id", id);
    qc.invalidateQueries({ queryKey: ["vendors"] });
  };

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="pattern-band text-primary-foreground">
        <div className="mx-auto max-w-6xl px-6 py-6 flex items-center justify-between">
          <Link to="/" className="font-display text-2xl">AllergyAfrica</Link>
          <nav className="flex gap-6 text-sm"><Link to="/">Dishes</Link><Link to="/languages">Languages</Link><Link to="/vendors">Vendors</Link><Link to="/community">Q&A</Link></nav>
        </div>
        <div className="mx-auto max-w-6xl px-6 pb-14 pt-6">
          <h1 className="font-display text-5xl sm:text-6xl">Vendor directory</h1>
          <p className="mt-4 max-w-xl text-lg opacity-90">Restaurants, markets and cooks listed by the community — with their dishes and what's in them.</p>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-6 py-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, city or dish…"
            className="flex-1 min-w-[240px] rounded-full border-2 border-foreground bg-card px-5 py-3 outline-none focus:border-primary" />
          {user ? (
            <div className="flex gap-2">
              <button onClick={() => setShowForm((s) => !s)} className="rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground">{showForm ? "Close form" : "+ List a vendor"}</button>
              <button onClick={() => supabase.auth.signOut()} className="rounded-full border px-4 py-3 text-sm">Sign out</button>
            </div>
          ) : <SignIn label="Sign in to list a vendor" />}
        </div>
        <div className="mt-4 flex flex-wrap gap-2 items-center">
          {(["all", ...KINDS.map((k) => k.v)] as const).map((k) => (
            <button key={k} onClick={() => setKind(k)} className={`rounded-full px-3 py-1 text-sm border ${kind === k ? "bg-secondary text-primary-foreground border-secondary" : "border-border"}`}>
              {k === "all" ? "All" : KINDS.find((x) => x.v === k)?.label}
            </button>
          ))}
          <span className="ml-3 text-sm text-muted-foreground">I avoid:</span>
          {ALLERGENS.map((a) => (
            <button key={a.name} onClick={() => setAvoid((p) => p.includes(a.name) ? p.filter((x) => x !== a.name) : [...p, a.name])}
              className={`rounded-full border px-3 py-1 text-sm ${avoid.includes(a.name) ? "bg-primary text-primary-foreground border-primary" : "border-border"}`}>{a.name}</button>
          ))}
        </div>

        {user && showForm && <VendorForm onDone={() => { setShowForm(false); qc.invalidateQueries({ queryKey: ["vendors"] }); }} />}

        <div className="mt-8 grid gap-5 md:grid-cols-2">
          {isLoading && <p className="text-muted-foreground">Loading vendors…</p>}
          {error && <p className="text-destructive">Couldn't load vendors. Please refresh.</p>}
          {!isLoading && list.length === 0 && <p className="text-muted-foreground">No vendors yet{user ? " — be the first to add one." : ". Sign in to add the first one."}</p>}
          {list.map((v) => (
            <article key={v.id} className="rounded-2xl border bg-card p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs uppercase tracking-widest text-secondary">{KINDS.find((k) => k.v === v.kind)?.label} · {v.city}, {v.country}</div>
                  <h2 className="font-display text-2xl mt-1">{v.name}</h2>
                </div>
                {user?.id === v.owner_id && <button onClick={() => remove(v.id)} className="text-xs text-destructive">Delete</button>}
              </div>
              {v.description && <p className="mt-2 text-sm">{v.description}</p>}
              {v.contact && <p className="mt-1 text-xs text-muted-foreground">{v.contact}</p>}
              <ul className="mt-4 space-y-2">
                {v.vendor_dishes.map((d) => {
                  const hits = d.allergens.filter((a) => avoid.includes(a as Allergen));
                  return (
                    <li key={d.id} className={`rounded-lg p-3 text-sm ${hits.length ? "bg-destructive/10 border border-destructive" : "bg-muted"}`}>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium">{d.name}</span>
                        {d.allergens.length === 0 && <span className="text-[10px] uppercase tracking-wider text-muted-foreground">no listed allergens</span>}
                        {d.allergens.map((a) => (
                          <span key={a} className={`rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wider ${hits.includes(a) ? "bg-destructive text-destructive-foreground" : "bg-accent text-accent-foreground"}`}>{a}</span>
                        ))}
                      </div>
                      {d.notes && <p className="mt-1 text-xs text-muted-foreground">{d.notes}</p>}
                    </li>
                  );
                })}
              </ul>
            </article>
          ))}
        </div>
        <p className="mt-10 text-xs text-muted-foreground">Listings are added by the community and not verified. Always confirm ingredients with the vendor.</p>
      </section>
    </main>
  );
}

type DishDraft = { name: string; allergens: Allergen[]; notes: string };

function VendorForm({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ name: "", kind: "restaurant" as Kind, city: "", country: "", contact: "", description: "" });
  const [dishes, setDishes] = useState<DishDraft[]>([{ name: "", allergens: [], notes: "" }]);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const upd = (i: number, p: Partial<DishDraft>) => setDishes((d) => d.map((x, j) => (j === i ? { ...x, ...p } : x)));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const valid = dishes.filter((d) => d.name.trim());
    if (f.name.trim().length < 2 || !f.city.trim() || !f.country.trim()) return setErr("Please add a name, city and country.");
    if (valid.length === 0) return setErr("Add at least one dish.");
    setSaving(true);
    const { data: v, error } = await supabase.from("vendors").insert({
      name: f.name.trim(), kind: f.kind, city: f.city.trim(), country: f.country.trim(),
      contact: f.contact.trim() || null, description: f.description.trim() || null,
    }).select("id").single();
    if (error || !v) { setSaving(false); return setErr("Couldn't save the vendor. Please try again."); }
    const { error: de } = await supabase.from("vendor_dishes").insert(valid.map((d) => ({ vendor_id: v.id, name: d.name.trim(), allergens: d.allergens, notes: d.notes.trim() || null })));
    setSaving(false);
    if (de) return setErr("Vendor saved, but dishes failed. Please try again.");
    onDone();
  };

  const input = "w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none focus:border-primary";
  return (
    <form onSubmit={submit} className="mt-6 rounded-2xl border-2 border-primary bg-card p-6 space-y-4">
      <h2 className="font-display text-2xl">List a vendor</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <input className={input} placeholder="Name *" maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <select className={input} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Kind })}>
          {KINDS.map((k) => <option key={k.v} value={k.v}>{k.label}</option>)}
        </select>
        <input className={input} placeholder="City *" maxLength={80} value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} />
        <input className={input} placeholder="Country *" maxLength={80} value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} />
        <input className={`${input} sm:col-span-2`} placeholder="Contact (phone, address, social) — optional" maxLength={200} value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} />
        <textarea className={`${input} sm:col-span-2`} rows={2} placeholder="Short description — optional" maxLength={1000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      </div>
      <div className="space-y-3">
        <h3 className="font-semibold">Dishes</h3>
        {dishes.map((d, i) => (
          <div key={i} className="rounded-xl bg-muted p-4 space-y-2">
            <div className="flex gap-2">
              <input className={input} placeholder="Dish name" maxLength={120} value={d.name} onChange={(e) => upd(i, { name: e.target.value })} />
              {dishes.length > 1 && <button type="button" onClick={() => setDishes((x) => x.filter((_, j) => j !== i))} className="text-sm text-destructive px-2">Remove</button>}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ALLERGENS.map((a) => {
                const on = d.allergens.includes(a.name);
                return <button type="button" key={a.name} onClick={() => upd(i, { allergens: on ? d.allergens.filter((x) => x !== a.name) : [...d.allergens, a.name] })}
                  className={`rounded-full border px-2.5 py-0.5 text-xs ${on ? "bg-destructive text-destructive-foreground border-destructive" : "border-border bg-card"}`}>{a.name}</button>;
              })}
            </div>
            <input className={input} placeholder="Allergen notes, e.g. 'crayfish in every pot, can leave out on request'" maxLength={500} value={d.notes} onChange={(e) => upd(i, { notes: e.target.value })} />
          </div>
        ))}
        <button type="button" onClick={() => setDishes((x) => [...x, { name: "", allergens: [], notes: "" }])} className="text-sm font-semibold text-primary">+ Add another dish</button>
      </div>
      {err && <p className="text-sm text-destructive">{err}</p>}
      <button disabled={saving} className="rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground disabled:opacity-50">{saving ? "Saving…" : "Publish listing"}</button>
    </form>
  );
}
