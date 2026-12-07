/**
 * Form definitions for the food-knowledge CMS. Each field has a `kind`:
 *  text, textarea, markdown, number, checkbox, language, select (options or `vocab` from /reference),
 *  countries, regions, tags (one per line), ref / refs (entity picker), list (repeater with `fields`).
 * The server validates everything again; these only drive the editor UI.
 */
const SOURCE = { name: "source", label: "Source", kind: "select", vocab: "contentSources", default: "editor" };
const LEVEL = { name: "level", label: "Level", kind: "select", options: [["contains", "Contains"], ["may_contain", "May contain"]], default: "contains" };
const ingredientLink = [
  { name: "ingredient", label: "Ingredient", kind: "ref", entity: "ingredients", required: true },
  { name: "displayName", label: "As written in the recipe", kind: "text", required: true },
  { name: "prevalence", label: "Prevalence", kind: "select", options: [["always", "Always / usually"], ["sometimes", "Some recipes"]], default: "always" },
  { name: "note", label: "Note", kind: "text" },
];
const slug = { name: "slug", label: "Slug", kind: "text", hint: "Leave empty to generate it from the name. Used in public links." };

export const CONTENT_TYPES = {
  dishes: {
    label: "Dish",
    plural: "Dishes",
    titleField: "name",
    publicPath: (r) => `/dishes/${r.slug}`,
    fields: [
      { name: "name", label: "English name", kind: "text", required: true },
      slug,
      { name: "description", label: "Description", kind: "textarea" },
      { name: "localNames", label: "Local names", kind: "list", itemLabel: "local name", fields: [{ name: "text", label: "Name", kind: "text", required: true }, { name: "language", label: "Language code", kind: "language" }, { name: "label", label: "Qualifier (e.g. Bambara, Ghana)", kind: "text", nullable: true }] },
      { name: "originLabel", label: "Place as the source wrote it", kind: "text" },
      { name: "countries", label: "Countries", kind: "countries" },
      { name: "regions", label: "Additional regions", kind: "regions", hint: "Regions of the chosen countries are added automatically." },
      { name: "cuisines", label: "Cuisines", kind: "refs", entity: "cuisines" },
      { name: "ingredients", label: "Ingredients", kind: "list", itemLabel: "ingredient", fields: ingredientLink },
      { name: "hiddenIngredients", label: "Hidden ingredients", kind: "list", itemLabel: "hidden ingredient", hint: "Things a diner would not expect from the name. Link an ingredient to include its allergens as “may contain”.", fields: [{ name: "name", label: "Description", kind: "text", required: true }, { name: "ingredient", label: "Linked ingredient (optional)", kind: "ref", entity: "ingredients" }, { name: "note", label: "Note", kind: "text" }, SOURCE] },
      { name: "declaredAllergens", label: "Declared allergens", kind: "list", itemLabel: "declared allergen", hint: "Allergens a source states for the whole dish. Entries from the original listing should not be removed without expert review.", fields: [{ name: "allergen", label: "Allergen", kind: "ref", entity: "allergens", required: true }, LEVEL, SOURCE, { name: "note", label: "Note", kind: "text" }] },
      { name: "allergenDeclarationRecorded", label: "The declared list is an explicit statement (even if empty)", kind: "checkbox", hint: "When ticked, any allergen the ingredients imply but the declaration lacks is flagged for review." },
      { name: "crossContamination", label: "Cross-contamination notes", kind: "list", itemLabel: "note", fields: [{ name: "note", label: "Note", kind: "textarea", required: true }, { name: "allergens", label: "Allergens at risk", kind: "refs", entity: "allergens" }, SOURCE] },
      { name: "preparationMethods", label: "Preparation methods", kind: "list", itemLabel: "method", fields: [{ name: "method", label: "Method", kind: "select", vocab: "preparationMethods", default: "boiled" }, { name: "description", label: "Description", kind: "textarea" }, SOURCE] },
    ],
  },
  ingredients: {
    label: "Ingredient",
    plural: "Ingredients",
    titleField: "name",
    publicPath: (r) => `/ingredients/${r.slug}`,
    fields: [
      { name: "name", label: "English name", kind: "text", required: true },
      slug,
      { name: "category", label: "Category", kind: "select", vocab: "ingredientCategories", default: "other" },
      { name: "description", label: "Description", kind: "textarea" },
      { name: "allergens", label: "Allergen relationships", kind: "list", itemLabel: "allergen", fields: [{ name: "allergen", label: "Allergen", kind: "ref", entity: "allergens", required: true }, { name: "relation", label: "Relation", kind: "select", vocab: "allergenRelations", default: "contains" }, { name: "note", label: "Note", kind: "text" }] },
      { name: "commonUses", label: "Common uses", kind: "tags" },
      { name: "crossContactWarnings", label: "Cross-contact warnings", kind: "tags" },
      { name: "labelWarning", label: "Label warning", kind: "text" },
    ],
  },
  synonyms: {
    label: "Synonym",
    plural: "Synonyms",
    titleField: "term",
    fields: [
      { name: "ingredient", label: "Ingredient", kind: "ref", entity: "ingredients", required: true },
      { name: "term", label: "Term", kind: "text", required: true },
      { name: "kind", label: "Kind", kind: "select", vocab: "synonymKinds", default: "local_name" },
      { name: "language", label: "Language code", kind: "language", hint: "BCP-47, e.g. yo, ha, ig, sw, am. Required for translations." },
      { name: "countries", label: "Countries where used", kind: "countries" },
      { name: "regions", label: "Regions where used", kind: "regions" },
      { name: "notes", label: "Notes", kind: "textarea" },
    ],
  },
  allergens: {
    label: "Allergen",
    plural: "Allergens",
    titleField: "name",
    publicPath: (r) => `/allergens/${r.slug}`,
    fields: [
      { name: "name", label: "Name", kind: "text", required: true },
      slug,
      { name: "order", label: "Display order", kind: "number" },
      { name: "description", label: "Explanation", kind: "textarea" },
      { name: "whereItHides", label: "Where it hides", kind: "textarea" },
      { name: "commonSources", label: "Common sources", kind: "tags" },
      { name: "labelTerms", label: "Label terms", kind: "tags" },
      { name: "crossReactivity", label: "Cross-reactivity", kind: "textarea" },
      { name: "aliases", label: "Other names", kind: "list", itemLabel: "name", fields: [{ name: "text", label: "Name", kind: "text", required: true }, { name: "language", label: "Language code", kind: "language" }] },
    ],
  },
  variations: {
    label: "Recipe variation",
    plural: "Variations",
    titleField: "name",
    fields: [
      { name: "dish", label: "Dish", kind: "ref", entity: "dishes", required: true },
      { name: "name", label: "Name", kind: "text", required: true },
      slug,
      { name: "description", label: "Description", kind: "textarea" },
      { name: "countries", label: "Countries", kind: "countries" },
      { name: "regions", label: "Regions", kind: "regions" },
      { name: "addedIngredients", label: "Added ingredients", kind: "list", itemLabel: "ingredient", hint: "Their allergens are added to the dish as “may contain”.", fields: ingredientLink },
      { name: "removedIngredients", label: "Left-out ingredients", kind: "refs", entity: "ingredients" },
      SOURCE,
      { name: "sourceNote", label: "Source note", kind: "text" },
    ],
  },
  cuisines: {
    label: "Regional cuisine",
    plural: "Cuisines",
    titleField: "name",
    fields: [
      { name: "name", label: "Name", kind: "text", required: true },
      slug,
      { name: "description", label: "Description", kind: "textarea" },
      { name: "countries", label: "Countries", kind: "countries" },
      { name: "regions", label: "Regions", kind: "regions" },
      { name: "staples", label: "Staples", kind: "tags" },
      { name: "allergenNotes", label: "Allergen notes", kind: "list", itemLabel: "note", fields: [{ name: "allergen", label: "Allergen", kind: "ref", entity: "allergens", required: true }, { name: "note", label: "Note", kind: "textarea", required: true }] },
    ],
  },
  articles: {
    label: "Article",
    plural: "Articles",
    titleField: "title",
    publicPath: (r) => `/learn/${r.slug}`,
    fields: [
      { name: "title", label: "Title", kind: "text", required: true },
      slug,
      { name: "summary", label: "Summary", kind: "textarea" },
      { name: "category", label: "Category", kind: "select", vocab: "articleCategories", default: "allergen_basics" },
      { name: "language", label: "Language code", kind: "language", default: "en" },
      { name: "authorName", label: "Author shown", kind: "text" },
      { name: "body", label: "Body (Markdown)", kind: "markdown" },
      { name: "allergens", label: "Related allergens", kind: "refs", entity: "allergens" },
      { name: "dishes", label: "Related dishes", kind: "refs", entity: "dishes" },
      { name: "ingredients", label: "Related ingredients", kind: "refs", entity: "ingredients" },
    ],
  },
};

export const CONTENT_TYPE_NAMES = Object.keys(CONTENT_TYPES);

export const STATUS_LABELS = { draft: "Draft", in_review: "In review", published: "Published", archived: "Archived" };
export const VOCAB_LABEL = (value) => value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, " ");
