import { CheckIcon } from "@/components/common/icons.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";

/** What an account adds. Every item is a feature that exists for signed-in members. */
const BENEFITS = [
  "Save dishes, ingredients and favourite vendors",
  "Keep an allergy profile that AI checks are compared with on our server",
  "Keep a history of your AI checks, and rate the answers",
  "Ask and answer questions in the community",
  "List your food business and its allergen information",
];

/** Shared frame for the sign-in, registration and recovery screens. `benefits` adds the account summary. */
export function AuthCard({ title, subtitle, children, footer, benefits = false }) {
  return (
    <>
      <title>{`${title} — AllergyAfrica`}</title>
      <PageHeader title={title} subtitle={subtitle} />
      <section className={benefits ? "mx-auto grid max-w-4xl gap-8 px-4 py-8 sm:px-6 sm:py-12 md:grid-cols-[minmax(0,28rem)_1fr] md:items-start" : "mx-auto max-w-md px-4 py-8 sm:px-6 sm:py-12"}>
        <div>
          <div className="space-y-4 rounded-2xl border bg-card p-6 shadow-sm sm:p-8">{children}</div>
          {footer && <div className="mt-4 text-center text-sm">{footer}</div>}
        </div>
        {benefits && (
          <aside aria-labelledby="account-benefits" className="rounded-2xl border border-dashed p-6">
            <h2 id="account-benefits" className="font-display text-xl">With a free account you can</h2>
            <ul className="mt-4 space-y-3 text-sm">
              {BENEFITS.map((b) => (
                <li key={b} className="flex gap-2">
                  <CheckIcon className="mt-0.5 text-secondary" />
                  {b}
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-muted-foreground">Browsing dishes, the language hub and the AI checker work without an account.</p>
          </aside>
        )}
      </section>
    </>
  );
}
