import { useSearchParams } from "react-router";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { AllergenChecker } from "./AllergenChecker.jsx";

export function CheckerPage() {
  const [params] = useSearchParams();
  return (
    <>
      <title>AI allergen checker — AllergyAfrica</title>
      <PageHeader
        title="AI allergen checker"
        subtitle="Dish names, homemade meals, restaurant ingredient lists and local-language names. Educational guidance, never a safety guarantee."
      />
      <AllergenChecker
        initialText={params.get("text") ?? ""}
        initialMode={params.get("mode") ?? (params.get("text") ? "dish_name" : undefined)}
        initialLanguage={params.get("lang") ?? undefined}
      />
    </>
  );
}
