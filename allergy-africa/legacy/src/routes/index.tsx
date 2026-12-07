import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AllergenChecker } from "@/components/AllergenChecker";
import { ALLERGENS, DISHES, INGREDIENTS, PHRASES, type Allergen } from "@/data/dishes";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "AllergyAfrica — Food allergy guide for African dishes" },
      { name: "description", content: "Identify allergens in African dishes and ingredients, with local-language names and phrases to stay safe." },
      { property: "og:title", content: "AllergyAfrica — Food allergy guide for African dishes" },
      { property: "og:description", content: "Identify allergens in African dishes, with local-language names and safety phrases." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const [q, setQ] = useState("");
  const [avoid, setAvoid] = useState<Allergen[]>([]);
  const results = useMemo(() => {
    const s = q.toLowerCase();
    return DISHES.filter((d) =>
      !s || [d.name, d.local, d.region, d.description, ...d.hidden, ...(INGREDIENTS[d.name] ?? []).map((i) => i.name)].join(" ").toLowerCase().includes(s),
    );
  }, [q]);
  const toggle = (a: Allergen) => setAvoid((p) => (p.includes(a) ? p.filter((x) => x !== a) : [...p, a]));

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="pattern-band text-primary-foreground">
        <div className="mx-auto max-w-6xl px-6 py-6 flex items-center justify-between">
          <span className="font-display text-2xl">AllergyAfrica</span>
          <nav className="hidden sm:flex gap-6 text-sm">
            <a href="#dishes">Dishes</a><a href="#ask">Ask AI</a><a href="#allergens">Allergens</a><a href="#phrases">Phrases</a><Link to="/languages">Languages</Link><Link to="/vendors">Vendors</Link><Link to="/community">Q&A</Link>
          </nav>
        </div>
        <div className="mx-auto max-w-6xl px-6 pb-20 pt-10">
          <h1 className="font-display text-5xl sm:text-7xl leading-[1.02] max-w-3xl">Know what's in the pot before it's on your plate.</h1>
          <p className="mt-6 max-w-xl text-lg opacity-90">Allergen guidance for African dishes — including the hidden ones like crayfish powder, yaji and niter kibbeh — in the languages you eat in.</p>
        </div>
      </header>

      <section id="dishes" className="mx-auto max-w-6xl px-6 py-16">
        <h2 className="font-display text-4xl">Check a dish</h2>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search egusi, suya, injera, crayfish…"
          className="mt-6 w-full rounded-full border-2 border-foreground bg-card px-6 py-4 text-lg outline-none focus:border-primary" />
        <div className="mt-5 flex flex-wrap gap-2 items-center">
          <span className="text-sm text-muted-foreground mr-1">I avoid:</span>
          {ALLERGENS.map((a) => (
            <button key={a.name} onClick={() => toggle(a.name)}
              className={`rounded-full border px-3 py-1 text-sm transition ${avoid.includes(a.name) ? "bg-primary text-primary-foreground border-primary" : "border-border hover:border-foreground"}`}>
              {a.name}
            </button>
          ))}
        </div>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((d) => {
            const hits = d.allergens.filter((a) => avoid.includes(a));
            return (
              <article key={d.name} className={`rounded-2xl border bg-card p-6 ${hits.length ? "border-destructive border-2" : ""}`}>
                <div className="text-xs uppercase tracking-widest text-muted-foreground">{d.region}</div>
                <h3 className="font-display text-2xl mt-1">{d.name}</h3>
                <div className="text-sm italic text-secondary">{d.local}</div>
                <p className="mt-3 text-sm">{d.description}</p>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {d.allergens.length === 0 && <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs">No major allergens typical</span>}
                  {d.allergens.map((a) => (
                    <span key={a} className={`rounded-full px-2.5 py-0.5 text-xs ${hits.includes(a) ? "bg-destructive text-destructive-foreground" : "bg-accent text-accent-foreground"}`}>{a}</span>
                  ))}
                </div>
                <p className="mt-4 text-xs text-muted-foreground"><b className="text-foreground">Watch for:</b> {d.hidden.join(" · ")}</p>
                <details className="mt-4 group">
                  <summary className="cursor-pointer text-sm font-semibold text-primary">Ingredients & why ({(INGREDIENTS[d.name] ?? []).length})</summary>
                  <ul className="mt-3 space-y-2">
                    {(INGREDIENTS[d.name] ?? []).map((ing) => {
                      const bad = ing.allergens?.some((a) => avoid.includes(a));
                      return (
                        <li key={ing.name} className={`rounded-lg p-2.5 text-sm ${bad ? "bg-destructive/10" : "bg-muted"}`}>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium">{ing.name}</span>
                            {ing.allergens?.map((a) => (
                              <span key={a} className={`rounded-full px-2 py-0.5 text-[10px] uppercase tracking-wider ${avoid.includes(a) ? "bg-destructive text-destructive-foreground" : "bg-accent text-accent-foreground"}`}>{a}</span>
                            ))}
                          </div>
                          {ing.note && <p className="mt-1 text-xs text-muted-foreground">{ing.note}</p>}
                        </li>
                      );
                    })}
                  </ul>
                </details>
                {hits.length > 0 && <p className="mt-3 text-sm font-semibold text-destructive">Contains {hits.join(", ")} — avoid or ask.</p>}
              </article>
            );
          })}
          {results.length === 0 && <p className="text-muted-foreground">No dishes found.</p>}
        </div>
      </section>

      <AllergenChecker />

      <section id="allergens" className="bg-muted">
        <div className="mx-auto max-w-6xl px-6 py-16">
          <h2 className="font-display text-4xl">Where allergens hide</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {ALLERGENS.map((a) => (
              <div key={a.name} className="rounded-xl bg-card p-5 border-l-4 border-primary">
                <div className="font-display text-xl">{a.name}</div>
                <p className="mt-1 text-sm text-muted-foreground">{a.note}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="phrases" className="mx-auto max-w-6xl px-6 py-16">
        <h2 className="font-display text-4xl">Say it at the buka</h2>
        <p className="mt-2 text-muted-foreground"><Link to="/languages" className="font-semibold text-primary underline">See all languages →</Link> Phrases to tell vendors and cooks about your allergy. Verify with a native speaker.</p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {PHRASES.map((p) => (
            <div key={p.lang} className="rounded-xl border p-5">
              <div className="text-xs uppercase tracking-widest text-secondary">{p.lang}</div>
              <div className="font-display text-2xl mt-1">{p.text}</div>
              <div className="text-sm text-muted-foreground mt-1">{p.en}</div>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t">
        <p className="mx-auto max-w-6xl px-6 py-8 text-xs text-muted-foreground">Educational only — recipes vary by cook. Always ask, and carry prescribed medication. Not medical advice.</p>
      </footer>
    </main>
  );
}
