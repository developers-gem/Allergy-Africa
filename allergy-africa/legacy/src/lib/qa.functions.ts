import { createServerFn } from "@tanstack/react-start";

export const suggestAnswer = createServerFn({ method: "POST" })
  .inputValidator((d: { title: string; body?: string; language: string }) => {
    const title = String(d?.title ?? "").trim().slice(0, 200);
    const body = String(d?.body ?? "").trim().slice(0, 2000);
    const language = String(d?.language ?? "English").replace(/[^\p{L} ()'-]/gu, "").slice(0, 40) || "English";
    if (title.length < 5) throw new Error("Question too short.");
    return { title, body, language };
  })
  .handler(async ({ data }): Promise<{ text?: string; error?: string }> => {
    const { generateResponse, GatewayError, RateLimitError, PaymentRequiredError } = await import("@lovable.dev/ai-gateway");
    try {
      const res = await generateResponse({
        model: "openai/gpt-6-astra",
        instructions: `You are a food allergy educator for African cuisines and their local ingredient names. Answer the community question helpfully in 80-180 words, written entirely in ${data.language}${data.language === "Amharic" ? " (Geʽez script)" : ""}. Mention common hidden allergens (crayfish powder, stockfish, yaji/kuli-kuli, niter kibbeh, bouillon cubes, benniseed) when relevant. Never say a food is guaranteed safe; advise confirming with the cook and carrying prescribed medication. Plain text, no markdown headings.`,
        input: `Question: ${data.title}\n${data.body}`,
      });
      let out = "";
      for (const item of (res as { output?: unknown[] }).output ?? []) {
        const m = item as { type?: string; content?: { type: string; text?: string }[] };
        if (m.type === "message") for (const c of m.content ?? []) if (c.type === "output_text") out += c.text ?? "";
      }
      return out ? { text: out.trim() } : { error: "No answer came back. Please try again." };
    } catch (e) {
      console.error("suggestAnswer failed", e);
      if (e instanceof RateLimitError) return { error: "Too many requests — try again in a minute." };
      if (e instanceof PaymentRequiredError) return { error: "The AI service is out of credits." };
      if (e instanceof GatewayError) return { error: "The AI couldn't answer right now." };
      return { error: "Something went wrong." };
    }
  });
