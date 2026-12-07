import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { LANGUAGES, PHRASE_KEYS, type PhraseKey } from "@/data/languages";

export const Route = createFileRoute("/languages")({
  head: () => ({
    meta: [
      { title: "Language hub — AllergyAfrica" },
      { name: "description", content: "Allergy phrases and dish names across African languages and dialects — Yoruba, Hausa, Igbo, Swahili, Twi, Amharic, Wolof, Zulu and more." },
      { property: "og:title", content: "Language hub — AllergyAfrica" },
      { property: "og:description", content: "Tap-to-copy allergy phrases and local dish names across African languages." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LanguagesPage,
});

function LanguagesPage() {
  const [active, setActive] = useState(LANGUAGES[0]!.id);
  const [q, setQ] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const lang = LANGUAGES.find((l) => l.id === active) ?? LANGUAGES[0]!;
  const filtered = useMemo(() => {
    const s = q.toLowerCase();
    return LANGUAGES.filter((l) => !s || [l.name, l.native, l.regions, ...l.dialects].join(" ").toLowerCase().includes(s));
  }, [q]);

  const copy = async (id: string, text: string) => {
    try { await navigator.clipboard.writeText(text); } catch { /* clipboard unavailable */ }
    setCopied(id);
    setTimeout(() => setCopied((c) => (c === id ? null : c)), 1500);
  };

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="pattern-band text-primary-foreground">
        <div className="mx-auto max-w-6xl px-6 py-6 flex items-center justify-between">
          <Link to="/" className="font-display text-2xl">AllergyAfrica</Link>
          <nav className="flex gap-6 text-sm"><Link to="/">Dishes</Link><Link to="/languages">Languages</Link><Link to="/vendors">Vendors</Link><Link to="/community">Q&A</Link></nav>
        </div>
        <div className="mx-auto max-w-6xl px-6 pb-14 pt-6">
          <h1 className="font-display text-5xl sm:text-6xl">Language hub</h1>
          <p className="mt-4 max-w-xl text-lg opacity-90">Allergy phrases and dish names in {LANGUAGES.length} African languages. Tap any phrase to copy it and show it to a cook.</p>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-6 py-10 grid gap-8 md:grid-cols-[260px_1fr]">
        <aside>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a language or dialect…"
            className="w-full rounded-full border-2 border-foreground bg-card px-4 py-2.5 text-sm outline-none focus:border-primary" />
          <ul className="mt-4 space-y-1">
            {filtered.map((l) => (
              <li key={l.id}>
                <button onClick={() => setActive(l.id)} aria-current={l.id === active}
                  className={`w-full text-left rounded-xl px-4 py-2.5 transition ${l.id === active ? "bg-secondary text-primary-foreground" : "hover:bg-muted"}`}>
                  <div className="font-semibold">{l.name}</div>
                  <div className="text-xs opacity-75">{l.native} · {l.regions}</div>
                </button>
              </li>
            ))}
            {filtered.length === 0 && <li className="text-sm text-muted-foreground px-2">No match.</li>}
          </ul>
        </aside>

        <div>
          <div className="text-xs uppercase tracking-widest text-secondary">{lang.family}</div>
          <h2 className="font-display text-4xl mt-1">{lang.name} <span className="text-muted-foreground text-2xl">{lang.native}</span></h2>
          <p className="mt-1 text-sm text-muted-foreground">Spoken in {lang.regions}</p>
          <div className="mt-4 flex flex-wrap gap-1.5 items-center">
            <span className="text-sm text-muted-foreground mr-1">Dialects:</span>
            {lang.dialects.map((d) => <span key={d} className="rounded-full bg-accent text-accent-foreground px-3 py-0.5 text-xs">{d}</span>)}
          </div>

          <h3 className="font-display text-2xl mt-10">Allergy phrases</h3>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {(Object.keys(PHRASE_KEYS) as PhraseKey[]).map((k) => {
              const text = lang.phrases[k];
              const id = `${lang.id}-${k}`;
              return text ? (
                <button key={k} onClick={() => copy(id, text)} className="text-left rounded-xl border bg-card p-5 hover:border-primary transition">
                  <div className="font-display text-xl">{text}</div>
                  <div className="text-sm text-muted-foreground mt-1">{PHRASE_KEYS[k]}</div>
                  <div className="text-xs mt-2 font-semibold text-primary">{copied === id ? "Copied ✓" : "Tap to copy"}</div>
                </button>
              ) : (
                <div key={k} className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
                  <div>{PHRASE_KEYS[k]}</div><div className="text-xs mt-1">Translation needed</div>
                </div>
              );
            })}
          </div>

          <h3 className="font-display text-2xl mt-10">Dish names</h3>
          <div className="mt-4 flex flex-wrap gap-2">
            {Object.entries(lang.dishes).map(([en, local]) => {
              const id = `${lang.id}-dish-${en}`;
              return (
                <button key={en} onClick={() => copy(id, local)} className="rounded-xl bg-muted px-4 py-2.5 text-left hover:bg-accent transition">
                  <div className="font-semibold">{local}</div>
                  <div className="text-xs text-muted-foreground">{copied === id ? "Copied ✓" : en}</div>
                </button>
              );
            })}
          </div>

          {!lang.verified && <p className="mt-10 text-xs text-muted-foreground">Translations not yet checked by a native speaker — please verify before relying on them.</p>}
        </div>
      </section>
    </main>
  );
}
