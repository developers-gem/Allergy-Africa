<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

- Vendor directory data lives in Lovable Cloud tables (vendors, vendor_dishes) read/written from the browser client under RLS; owners manage only their own rows — keeps the directory simple without server functions.
- AI calls go through createServerFn in src/lib/*.functions.ts using @lovable.dev/ai-gateway — keeps prompts and keys server-side.
- Language hub content is data-driven from src/data/languages.ts (phrase keys + dish names keyed by DISHES names) — add a language by appending an entry, no UI changes needed.
- Shared sign-in UI and useUser hook live in src/components/auth.tsx — reuse for any page with signed-in actions.
- Community Q&A (questions, answers) follows the vendor pattern: public read, owner-only writes via RLS from the browser client.
