import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { analyzeDish, LANGUAGES, type Analysis, type Language } from "@/lib/analyze.functions";

const EXAMPLES = [
  "Egusi soup with stockfish, ugu leaves, palm oil and iru",
  "Suya with yaji and sliced onions",
  "Doro wat with injera",
];

export function AllergenChecker() {
  const run = useServerFn(analyzeDish);
  const [text, setText] = useState("");
  const [lang, setLang] = useState<Language>("English");
  const [loading, setLoading] = useState(false);
  const [res, setRes] = useState<Analysis | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const submit = async () => {
    setLoading(true); setErr(null); setRes(null);
    try {
      const r = await run({ data: { text, language: lang } });
      if (r.error) setErr(r.error); else setRes(r.result ?? null);
    } catch (e) { setErr(e instanceof Error ? e.message : "Something went wrong."); }
    finally { setLoading(false); }
  };

  return (
    <section id="ask" className="bg-secondary text-primary-foreground">
      <div className="mx-auto max-w-6xl px-6 py-16">
        <h2 className="font-display text-4xl">Ask about any dish</h2>
        <p className="mt-2 opacity-85 max-w-xl">Describe a dish or paste an ingredient list — in English or local names — and get likely allergens with each ingredient explained.</p>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={4000}
          placeholder="e.g. Ofe onugbu with ogiri, crayfish, okporoko…"
          className="mt-6 w-full rounded-2xl bg-card text-card-foreground p-5 text-base outline-none focus:ring-4 focus:ring-accent" />
        <div className="mt-5 flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Answer language">
          <span className="text-sm opacity-85 mr-1">Answer in:</span>
          {LANGUAGES.map((l) => (
            <button key={l} role="radio" aria-checked={lang === l} onClick={() => setLang(l)}
              className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${lang === l ? "bg-accent text-accent-foreground" : "border border-primary-foreground/40 hover:bg-primary-foreground/10"}`}>
              {l}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {EXAMPLES.map((e) => (
            <button key={e} onClick={() => setText(e)} className="rounded-full border border-primary-foreground/40 px-3 py-1 text-xs hover:bg-primary-foreground/10">{e}</button>
          ))}
        </div>
        <button onClick={submit} disabled={loading || text.trim().length < 3}
          className="mt-5 rounded-full bg-primary px-7 py-3 font-semibold text-primary-foreground disabled:opacity-50">
          {loading ? "Checking…" : "Check allergens"}
        </button>
        {err && <p className="mt-4 rounded-xl bg-destructive p-4 text-destructive-foreground">{err}</p>}
        {res && (
          <div className="mt-8 rounded-2xl bg-card text-card-foreground p-6 sm:p-8 space-y-6">
            <p className="text-lg">{res.summary}</p>
            <div>
              <h3 className="font-display text-2xl">Likely allergens</h3>
              {res.allergens.length === 0 && <p className="text-sm text-muted-foreground mt-2">None identified — still ask the cook.</p>}
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {res.allergens.map((a) => (
                  <li key={a.name} className={`rounded-xl border-l-4 p-4 bg-muted ${a.likelihood === "high" ? "border-destructive" : "border-accent"}`}>
                    <div className="font-semibold">{a.name} <span className="text-xs uppercase tracking-wider text-muted-foreground">· {a.likelihood === "high" ? "contains" : "possible"}</span></div>
                    <p className="text-sm text-muted-foreground mt-1">{a.reason}</p>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="font-display text-2xl">Ingredients explained</h3>
              <dl className="mt-3 divide-y">
                {res.ingredients.map((i) => (
                  <div key={i.term} className="py-3 grid sm:grid-cols-[180px_1fr] gap-1">
                    <dt className="font-semibold text-secondary">{i.term}</dt>
                    <dd className="text-sm">{i.meaning} <span className="text-muted-foreground">{i.allergenNote}</span></dd>
                  </div>
                ))}
              </dl>
            </div>
            <div>
              <h3 className="font-display text-2xl">Ask the cook</h3>
              <ul className="mt-2 list-disc pl-5 text-sm space-y-1">{res.askVendor.map((q) => <li key={q}>{q}</li>)}</ul>
            </div>
            <p className="text-xs text-muted-foreground">{lang !== "English" && "AI translations may be imperfect — confirm with a native speaker. "}AI-generated guidance. Recipes vary — always confirm with the cook. Not medical advice.</p>
          </div>
        )}
      </div>
    </section>
  );
}
