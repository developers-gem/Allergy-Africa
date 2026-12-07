import { Markdown } from "@/components/common/Markdown.jsx";
import { Notice } from "@/components/common/Notice.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { useAiStatus } from "@/hooks/queries.js";
import { formatDate } from "@/lib/utils.js";
import { LEGAL, privacyText, termsText } from "./legal.js";

function LegalPage({ title, subtitle, source }) {
  return (
    <>
      <title>{`${title} — AllergyAfrica`}</title>
      <PageHeader title={title} subtitle={subtitle} />
      <article className="mx-auto max-w-3xl px-6 py-10">
        {LEGAL.updated && <p className="text-sm text-muted-foreground">Last updated {formatDate(LEGAL.updated)}</p>}
        {!LEGAL.approved && (
          <Notice className="mt-4">
            This text describes how AllergyAfrica works today. It is being reviewed and may change before it is final.
          </Notice>
        )}
        <Markdown source={source} className="mt-6" />
      </article>
    </>
  );
}

export function PrivacyPage() {
  const status = useAiStatus();
  return (
    <LegalPage
      title="Privacy notice"
      subtitle="What personal data AllergyAfrica collects, why, who it is shared with and your rights."
      source={privacyText({ guestHistoryDays: status.data?.guestHistoryDays ?? 30 })}
    />
  );
}

export function TermsPage() {
  return <LegalPage title="Terms of use" subtitle="The rules for using AllergyAfrica, and what it can and cannot tell you." source={termsText()} />;
}
