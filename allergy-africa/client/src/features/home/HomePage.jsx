import { Link } from "react-router";
import { buttonClass } from "@/components/common/button.js";
import { GlobeIcon, RiskPossibleIcon, ShieldIcon, SparkIcon } from "@/components/common/icons.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { AllergenChecker } from "@/features/checker/AllergenChecker.jsx";
import { DishDirectory } from "@/features/dishes/DishDirectory.jsx";
import { AllergenGuide } from "./AllergenGuide.jsx";
import { PhraseShowcase } from "./PhraseShowcase.jsx";

/** What the product does, each linking to the part of the site that does it. */
const PILLARS = [
  { to: "/dishes", Icon: RiskPossibleIcon, title: "Clear risk levels", text: "Every allergen is marked high risk or possible risk, with where it comes from." },
  { to: "/learn", Icon: SparkIcon, title: "Hidden ingredients", text: "Crayfish powder, yaji, dawadawa, niter kibbeh: the extras recipes don't mention." },
  { to: "/languages", Icon: GlobeIcon, title: "In your languages", text: "Allergy phrases to show the cook, each marked with its review status." },
  { to: "/checker", Icon: ShieldIcon, title: "Never called safe", text: "We show what we know and what we don't. Always ask, and carry your medication." },
];

export function HomePage() {
  return (
    <>
      <title>AllergyAfrica — Food allergy guide for African dishes</title>
      <PageHeader
        size="hero"
        title="Know what's in the pot before it's on your plate."
        subtitle="Allergen guidance for African dishes — including the hidden ones like crayfish powder, yaji and niter kibbeh — in the languages you eat in."
      >
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <a href="#dishes" className={buttonClass({ variant: "inverse", size: "lg" })}>
            Look up a dish
          </a>
          <a href="#ask" className={buttonClass({ variant: "inverse-outline", size: "lg" })}>
            Describe a meal to the AI checker
          </a>
        </div>
      </PageHeader>
      <section aria-label="What AllergyAfrica does" className="border-b bg-card">
        <ul className="mx-auto grid max-w-6xl gap-px px-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
          {PILLARS.map((p) => (
            <li key={p.to}>
              <Link to={p.to} className="group flex h-full gap-3 rounded-xl px-2 py-5 hover:bg-muted/60 sm:px-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
                  <p.Icon className="size-5" />
                </span>
                <span>
                  <span className="block font-semibold group-hover:underline">{p.title}</span>
                  <span className="mt-0.5 block text-sm text-muted-foreground">{p.text}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <DishDirectory />
      <AllergenChecker />
      <AllergenGuide />
      <PhraseShowcase />
    </>
  );
}
