import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { SignIn, useUser } from "@/components/auth";
import { LANGUAGES } from "@/data/languages";
import { suggestAnswer } from "@/lib/qa.functions";

export const Route = createFileRoute("/community")({
  head: () => ({
    meta: [
      { title: "Community Q&A — AllergyAfrica" },
      { name: "description", content: "Ask and answer questions about African dishes, ingredients and food allergens — in Yoruba, Hausa, Igbo, Swahili, Twi, Amharic and more." },
      { property: "og:title", content: "Community Q&A — AllergyAfrica" },
      { property: "og:description", content: "Ask about African dishes and allergens and get answers in your language." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CommunityPage,
});

const LANG_OPTIONS = ["English", ...LANGUAGES.map((l) => l.name)];

const qaQuery = {
  queryKey: ["questions"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("questions")
      .select("id, owner_id, title, body, language, created_at, answers(id, owner_id, body, created_at)")
      .order("created_at", { ascending: false })
      .order("created_at", { ascending: true, referencedTable: "answers" });
    if (error) throw error;
    return data;
  },
};

const fmt = (d: string) => new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const input = "w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none focus:border-primary";

function CommunityPage() {
  const user = useUser();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery(qaQuery);
  const [q, setQ] = useState("");
  const [langFilter, setLangFilter] = useState("All");
  const [asking, setAsking] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ["questions"] });

  const list = useMemo(() => {
    const s = q.toLowerCase();
    return (data ?? []).filter((x) => (langFilter === "All" || x.language === langFilter) && (!s || `${x.title} ${x.body ?? ""}`.toLowerCase().includes(s)));
  }, [data, q, langFilter]);

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="pattern-band text-primary-foreground">
        <div className="mx-auto max-w-6xl px-6 py-6 flex items-center justify-between">
          <Link to="/" className="font-display text-2xl">AllergyAfrica</Link>
          <nav className="flex gap-5 text-sm"><Link to="/">Dishes</Link><Link to="/languages">Languages</Link><Link to="/vendors">Vendors</Link><Link to="/community">Q&A</Link></nav>
        </div>
        <div className="mx-auto max-w-6xl px-6 pb-14 pt-6">
          <h1 className="font-display text-5xl sm:text-6xl">Community Q&A</h1>
          <p className="mt-4 max-w-xl text-lg opacity-90">Ask about a dish, an ingredient or an allergen. Pick the language you want answers in.</p>
        </div>
      </header>

      <section className="mx-auto max-w-4xl px-6 py-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search questions…"
            className="flex-1 min-w-[220px] rounded-full border-2 border-foreground bg-card px-5 py-3 outline-none focus:border-primary" />
          {user ? (
            <div className="flex gap-2">
              <button onClick={() => setAsking((s) => !s)} className="rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground">{asking ? "Close" : "+ Ask a question"}</button>
              <button onClick={() => supabase.auth.signOut()} className="rounded-full border px-4 py-3 text-sm">Sign out</button>
            </div>
          ) : <SignIn label="Sign in to ask or answer" />}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {["All", ...LANG_OPTIONS].map((l) => (
            <button key={l} onClick={() => setLangFilter(l)} className={`rounded-full border px-3 py-1 text-sm ${langFilter === l ? "bg-secondary text-primary-foreground border-secondary" : "border-border"}`}>{l}</button>
          ))}
        </div>

        {user && asking && <AskForm onDone={() => { setAsking(false); refresh(); }} />}

        <div className="mt-8 space-y-5">
          {isLoading && <p className="text-muted-foreground">Loading questions…</p>}
          {error && <p className="text-destructive">Couldn't load questions. Please refresh.</p>}
          {!isLoading && list.length === 0 && <p className="text-muted-foreground">No questions yet{user ? " — ask the first one." : ". Sign in to ask the first one."}</p>}
          {list.map((x) => <QuestionCard key={x.id} q={x} userId={user?.id ?? null} onChange={refresh} />)}
        </div>
        <p className="mt-10 text-xs text-muted-foreground">Community and AI answers are not medical advice. Always confirm ingredients with the cook.</p>
      </section>
    </main>
  );
}

function AskForm({ onDone }: { onDone: () => void }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [language, setLanguage] = useState("English");
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 5) return setErr("Please write a question of at least 5 characters.");
    setSaving(true); setErr(null);
    const { error } = await supabase.from("questions").insert({ title: title.trim(), body: body.trim() || null, language });
    setSaving(false);
    if (error) return setErr("Couldn't post your question. Please try again.");
    onDone();
  };
  return (
    <form onSubmit={submit} className="mt-6 rounded-2xl border-2 border-primary bg-card p-6 space-y-3">
      <h2 className="font-display text-2xl">Ask the community</h2>
      <input className={input} maxLength={200} placeholder="e.g. Does ofe nsala usually contain crayfish?" value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea className={input} rows={3} maxLength={2000} placeholder="More details (optional)" value={body} onChange={(e) => setBody(e.target.value)} />
      <label className="flex items-center gap-3 text-sm">Answers in
        <select className={`${input} w-auto`} value={language} onChange={(e) => setLanguage(e.target.value)}>
          {LANG_OPTIONS.map((l) => <option key={l}>{l}</option>)}
        </select>
      </label>
      {err && <p className="text-sm text-destructive">{err}</p>}
      <button disabled={saving} className="rounded-full bg-primary px-6 py-2.5 font-semibold text-primary-foreground disabled:opacity-50">{saving ? "Posting…" : "Post question"}</button>
    </form>
  );
}

type Q = NonNullable<Awaited<ReturnType<typeof qaQuery.queryFn>>>[number];

function QuestionCard({ q, userId, onChange }: { q: Q; userId: string | null; onChange: () => void }) {
  const ask = useServerFn(suggestAnswer);
  const [answer, setAnswer] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ai, setAi] = useState<{ loading: boolean; text?: string; error?: string }>({ loading: false });

  const post = async () => {
    if (answer.trim().length < 2) return;
    setSaving(true); setErr(null);
    const { error } = await supabase.from("answers").insert({ question_id: q.id, body: answer.trim() });
    setSaving(false);
    if (error) return setErr("Couldn't post your answer.");
    setAnswer(""); onChange();
  };
  const del = async (table: "questions" | "answers", id: string) => {
    if (!confirm("Delete this?")) return;
    await supabase.from(table).delete().eq("id", id);
    onChange();
  };
  const getAi = async () => {
    setAi({ loading: true });
    try {
      const r = await ask({ data: { title: q.title, body: q.body ?? "", language: q.language } });
      setAi({ loading: false, ...r });
    } catch { setAi({ loading: false, error: "Something went wrong." }); }
  };

  return (
    <article className="rounded-2xl border bg-card p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-widest text-secondary">Answers in {q.language} · {fmt(q.created_at)}</div>
          <h2 className="font-display text-2xl mt-1">{q.title}</h2>
        </div>
        {userId === q.owner_id && <button onClick={() => del("questions", q.id)} className="text-xs text-destructive">Delete</button>}
      </div>
      {q.body && <p className="mt-2 text-sm whitespace-pre-line">{q.body}</p>}

      <div className="mt-5 space-y-3">
        {q.answers.map((a) => (
          <div key={a.id} className="rounded-xl bg-muted p-4">
            <p className="text-sm whitespace-pre-line">{a.body}</p>
            <div className="mt-2 flex justify-between text-xs text-muted-foreground">
              <span>Community member · {fmt(a.created_at)}</span>
              {userId === a.owner_id && <button onClick={() => del("answers", a.id)} className="text-destructive">Delete</button>}
            </div>
          </div>
        ))}
        {ai.text && (
          <div className="rounded-xl border-2 border-accent p-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-secondary mb-1">AI suggestion · {q.language}</div>
            <p className="text-sm whitespace-pre-line">{ai.text}</p>
            <p className="mt-2 text-xs text-muted-foreground">AI-generated, not saved. Translations may be imperfect.</p>
          </div>
        )}
        {ai.error && <p className="text-sm text-destructive">{ai.error}</p>}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {!ai.text && <button onClick={getAi} disabled={ai.loading} className="rounded-full border border-secondary px-4 py-1.5 text-sm text-secondary disabled:opacity-50">{ai.loading ? "Thinking…" : `Get AI answer in ${q.language}`}</button>}
      </div>

      {userId && (
        <div className="mt-4 space-y-2">
          <textarea className={input} rows={2} maxLength={3000} placeholder={`Write your answer in ${q.language}…`} value={answer} onChange={(e) => setAnswer(e.target.value)} />
          {err && <p className="text-sm text-destructive">{err}</p>}
          <button onClick={post} disabled={saving || answer.trim().length < 2} className="rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">{saving ? "Posting…" : "Post answer"}</button>
        </div>
      )}
    </article>
  );
}
