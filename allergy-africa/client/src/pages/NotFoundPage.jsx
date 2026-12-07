import { buttonClass } from "@/components/common/button.js";
import { Link } from "react-router";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { useNoIndex } from "@/lib/seo.js";

export function NotFoundPage({ title = "Page not found", message = "We couldn't find what you were looking for." }) {
  useNoIndex();
  return (
    <>
      <title>{`${title} — AllergyAfrica`}</title>
      <PageHeader title={title} subtitle={message} />
      <section className="mx-auto max-w-3xl px-6 py-12 text-center">
        <Link to="/" className={buttonClass({ size: "lg" })}>Back to dishes</Link>
      </section>
    </>
  );
}
