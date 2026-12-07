import { createServerFn } from "@tanstack/react-start";

export const LANGUAGES = ["English", "Yoruba", "Hausa", "Igbo", "Swahili", "Twi", "Amharic"] as const;
export type Language = (typeof LANGUAGES)[number];

export type Analysis = {
  summary: string;
  allergens: { name: string; likelihood: "high" | "possible"; reason: string }[];
  ingredients: { term: string; meaning: string; allergenNote: string }[];
  askVendor: string[];
};

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "allergens", "ingredients", "askVendor"],
  properties: {
    summary: { type: "string" },
    allergens: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "likelihood", "reason"], properties: {
      name: { type: "string" }, likelihood: { type: "string", enum: ["high", "possible"] }, reason: { type: "string" } } } },
    ingredients: { type: "array", items: { type: "object", additionalProperties: false, required: ["term", "meaning", "allergenNote"], properties: {
      term: { type: "string" }, meaning: { type: "string" }, allergenNote: { type: "string" } } } },
    askVendor: { type: "array", items: { type: "string" } },
  },
};

const SYSTEM = `You are a food allergy educator specialising in African cuisines (West, East, North, Central, Southern Africa) and their local-language ingredient names (Yoruba, Hausa, Igbo, Twi, Wolof, Swahili, Amharic, etc).
Given a dish description or ingredient list, identify likely major allergens (Peanut, Tree nut, Fish, Shellfish, Egg, Milk, Wheat/Gluten, Soy, Sesame, plus others if relevant). Include hidden ones typical of regional recipes (crayfish powder, stockfish, yaji/kuli-kuli, niter kibbeh, bouillon cubes, dawadawa, ogiri, benniseed). Mark "high" if explicitly present, "possible" if commonly added or cross-contact.
Explain every local or unfamiliar ingredient name in plain English with its allergen relevance. Give 2-4 short questions to ask the cook. Be concise. Never claim a dish is safe; this is education, not medical advice.`;

export const analyzeDish = createServerFn({ method: "POST" })
  .inputValidator((d: { text: string; language?: string }) => {
    const text = String(d?.text ?? "").trim();
    const language = LANGUAGES.includes(d?.language as Language) ? (d.language as Language) : "English";
    if (text.length < 3 || text.length > 4000) throw new Error("Please enter between 3 and 4000 characters.");
    return { text, language };
  })
  .handler(async ({ data }): Promise<{ result?: Analysis; error?: string }> => {
    const { generateResponse, GatewayError, PaymentRequiredError, RateLimitError } = await import("@lovable.dev/ai-gateway");
    try {
      const res = await generateResponse({
        model: "openai/gpt-6-astra",
        instructions: SYSTEM + (data.language === "English" ? "" : `\n\nWrite ALL text values (summary, reasons, meanings, allergenNote, askVendor) in ${data.language}${data.language === "Amharic" ? " using Ge\u02bdez script" : ""}. Keep the allergen "name" in ${data.language} followed by the English name in parentheses, e.g. "ẹ̀pà (Peanut)". Keep ingredient "term" as written by the user. Use natural, everyday wording a market vendor would understand.`),
        input: data.text,
        text: { format: { type: "json_schema", name: "allergen_analysis", schema, strict: true } },
      });
      let out = "";
      for (const item of (res as { output?: unknown[] }).output ?? []) {
        const content = (item as { type?: string; content?: { type: string; text?: string }[] });
        if (content.type === "message") for (const c of content.content ?? []) if (c.type === "output_text") out += c.text ?? "";
      }
      return { result: JSON.parse(out) as Analysis };
    } catch (e) {
      console.error("analyzeDish failed", e);
      if (e instanceof RateLimitError) return { error: "Too many requests right now — please try again in a minute." };
      if (e instanceof PaymentRequiredError) return { error: "The AI service is out of credits. Please try later." };
      if (e instanceof GatewayError) return { error: "The AI couldn't analyse this right now. Please try again." };
      return { error: "Something went wrong reading the result. Please try again." };
    }
  });
