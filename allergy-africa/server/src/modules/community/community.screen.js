import { CLAIM, NEGATED, NO_GUARANTEE } from "../ai/ai.postprocess.js";

/**
 * Automatic screening of community text for food-safety claims, run on every post and edit and on
 * AI suggestions. It recognises English wording only, and it is a safety net, not a fact check.
 *
 *  safety_claim    says a food is safe / allergen-free / risk-free          → held for approval
 *  dangerous_myth  repeats an allergy myth that can kill (cooking destroys   → held for approval
 *                  allergens, "a little won't hurt", no need for adrenaline…)
 *  uncertain       an unverified ingredient or safety statement             → highlighted for readers
 *  links           contains a link (spam control)                            → held for approval
 *
 * Each flag carries the exact sentence (`excerpt`) so the UI can highlight it in the post.
 */

const MYTHS = [
  /\b(?:cook(?:ing|ed)?|boil(?:ing|ed)?|fry(?:ing)?|fried|heat(?:ing|ed)?|roast(?:ing|ed)?|bak(?:e|ing|ed)|wash(?:ing|ed)?)\b[^.!?\n]{0,50}\b(?:destroys?|kills?|removes?|gets? rid of|neutrali[sz]es?|breaks? down)\b[^.!?\n]{0,40}\ballerg/i,
  /\b(?:a (?:little|small amount|tiny bit|bit|small taste)|small amounts?|tiny amounts?|just a taste|one bite|a few (?:bites|drops))\b[^.!?\n]{0,50}\b(?:won'?t|will not|can'?t|cannot|doesn'?t|does not|never)\b[^.!?\n]{0,25}\b(?:hurt|harm|matter|cause|trigger|affect)/i,
  /\b(?:don'?t|do not|no need to|never|doesn'?t|does not)\b[^.!?\n]{0,25}\b(?:need|use|carry|bother)\b[^.!?\n]{0,40}\b(?:epi-?pens?|adrenaline|epinephrine|auto-?injectors?)/i,
  /\b(?:antihistamines?|piriton|benadryl|cetirizine|loratadine|chlorpheniramine)\b[^.!?\n]{0,60}\b(?:instead of|is enough|are enough|all you need|rather than|no need for|replaces?)\b/i,
  /\b(?:herbs?|herbal|honey|charcoal|palm oil|milk|lime|bitter kola|garlic|ginger|salt water|vinegar)\b[^.!?\n]{0,50}\b(?:cures?|treats?|stops?|reverses?|heals?)\b[^.!?\n]{0,40}\b(?:allerg|reactions?|anaphyla|swelling)/i,
  /\b(?:make|making|induce|inducing|force|forcing)\b[^.!?\n]{0,25}\bvomit/i,
  /\b(?:wait|see if|watch)\b[^.!?\n]{0,40}\b(?:before|instead of)\b[^.!?\n]{0,30}\b(?:adrenaline|epinephrine|epi-?pen|auto-?injector|calling|hospital|emergency)/i,
  /\b(?:will|always|definitely|surely)\s+(?:grow|outgrow)\b[^.!?\n]{0,30}\ballerg/i,
];

const UNCERTAIN = [
  /\b(?:probably|should be|i think|i believe|i guess|most likely|usually|normally|typically|generally|i don'?t think|pretty sure|might be|i'?m sure|as far as i know)\b[^.!?\n]{0,70}\b(?:safe|fine|okay|ok|harmless|no\s+\w+(?:\s+\w+)?\s+in\b|doesn'?t (?:have|contain|use|include)|don'?t (?:have|contain|use|add|put|include)|without|free (?:of|from))\b/i,
  /\b(?:there'?s|there is|there are|it has|it contains|they use|they put)\s+no\s+\w+/i,
  /\b(?:doesn'?t|does not|don'?t|do not|never|won'?t)\s+(?:contains?|have|has|use|uses|include|includes|add|adds|put|puts)\b\s+(?:any\s+)?(?:peanuts?|groundnuts?|nuts?|crayfish|shrimps?|prawns?|fish|stockfish|eggs?|milk|dairy|wheat|gluten|soy|soya|sesame|benniseed|shellfish|egusi|seafood)\b/i,
];

/** Cautionary wording the shared claim pattern would otherwise catch ("nothing is guaranteed"). */
const CAUTION = /\b(?:nothing|no food|no dish|nobody|no one)\b[^.!?\n]{0,30}\b(?:guarantee|safe)|\b(?:can'?t|cannot|never) (?:be )?guarantee/i;

const LINK = /\bhttps?:\/\/|\bwww\.[a-z0-9-]+\.[a-z]{2,}/i;

export const SCREEN_MESSAGES = Object.freeze({
  safety_claim: "Says a food is safe or free from allergens. Nobody can guarantee that: recipes, suppliers and kitchens vary.",
  dangerous_myth: "Repeats a common allergy myth that can be dangerous. Follow advice from a doctor or allergist and your own allergy action plan.",
  uncertain: "An unverified claim about ingredients or safety. Recipes vary by cook: confirm with the cook before eating.",
  links: "Contains a link. Posts with links are checked by a moderator before they appear.",
});

/** Kinds that hold a post for moderator approval. */
export const HOLDING_KINDS = Object.freeze(["safety_claim", "dangerous_myth", "links"]);

function sentences(text) {
  return (String(text).match(/[^.!?\n]+[.!?]*/g) ?? []).map((s) => s.trim()).filter(Boolean);
}

/**
 * @param {...string} texts title, body…
 * @returns {{ flags: {kind, excerpt, message}[], hold: string[] }} hold: the holding kinds found
 */
export function screenText(...texts) {
  const flags = [];
  const seen = new Set();
  const add = (kind, excerpt) => {
    const key = `${kind}:${excerpt}`;
    if (seen.has(key)) return;
    seen.add(key);
    flags.push({ kind, excerpt: excerpt.slice(0, 300), message: SCREEN_MESSAGES[kind] });
  };
  for (const text of texts.filter(Boolean)) {
    for (const s of sentences(text)) {
      if (MYTHS.some((re) => re.test(s))) add("dangerous_myth", s);
      else if (NEGATED.test(s) || NO_GUARANTEE.test(s) || CAUTION.test(s)) continue;
      else if (CLAIM.test(s)) add("safety_claim", s);
      else if (UNCERTAIN.some((re) => re.test(s))) add("uncertain", s);
    }
    const link = LINK.exec(text);
    if (link) add("links", sentences(text).find((s) => LINK.test(s)) ?? link[0]);
  }
  return { flags, hold: [...new Set(flags.filter((f) => HOLDING_KINDS.includes(f.kind)).map((f) => f.kind))] };
}
