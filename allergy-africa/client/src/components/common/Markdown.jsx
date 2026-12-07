import { Fragment } from "react";
import { Link } from "react-router";
import { safeHref } from "@/lib/content.js";

/**
 * Minimal, safe Markdown renderer for editorial articles: headings (## / ###), paragraphs, bullet and
 * numbered lists, **bold**, *italic*, `code` and [links](url). It builds React elements, so text is
 * always escaped; raw HTML is shown as text. Only site-relative and https links become links.
 */
export function Markdown({ source = "", className }) {
  return <div className={className}>{blocks(source).map((b, i) => renderBlock(b, i))}</div>;
}

function blocks(source) {
  const out = [];
  let para = [];
  let list = null;
  const flush = () => {
    if (para.length) out.push({ type: "p", text: para.join(" ") });
    para = [];
    if (list) out.push(list);
    list = null;
  };
  for (const raw of source.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    let m;
    if (!line.trim()) flush();
    else if ((m = /^(#{2,4})\s+(.*)$/.exec(line))) {
      flush();
      out.push({ type: `h${m[1].length}`, text: m[2] });
    } else if ((m = /^\s*[-*]\s+(.*)$/.exec(line))) {
      if (para.length || list?.type !== "ul") flush();
      list ??= { type: "ul", items: [] };
      list.items.push(m[1]);
    } else if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(line))) {
      if (para.length || list?.type !== "ol") flush();
      list ??= { type: "ol", items: [] };
      list.items.push(m[1]);
    } else if (list && /^\s{2,}\S/.test(raw)) {
      list.items[list.items.length - 1] += ` ${line.trim()}`;
    } else {
      if (list) flush();
      para.push(line.trim());
    }
  }
  flush();
  return out;
}

const HEADING = { h2: "mt-8 font-display text-2xl", h3: "mt-6 font-display text-xl", h4: "mt-4 font-semibold" };

function renderBlock(b, key) {
  if (b.type === "ul" || b.type === "ol") {
    const List = b.type;
    return (
      <List key={key} className={`mt-3 space-y-1 pl-6 ${b.type === "ul" ? "list-disc" : "list-decimal"}`}>
        {b.items.map((item, i) => (
          <li key={i}>{inline(item)}</li>
        ))}
      </List>
    );
  }
  if (b.type === "p") return <p key={key} className="mt-4 leading-relaxed">{inline(b.text)}</p>;
  const H = b.type;
  return <H key={key} className={HEADING[H]}>{inline(b.text)}</H>;
}

const TOKEN = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|_[^_\s][^_]*_|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;


function inline(text) {
  return text.split(TOKEN).map((part, i) => {
    if (!part) return null;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`")) return <code key={i} className="rounded bg-muted px-1">{part.slice(1, -1)}</code>;
    if (/^(\*[^*]|_)/.test(part) && part.length > 2 && part.at(-1) === part[0]) return <em key={i}>{part.slice(1, -1)}</em>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) {
      const target = safeHref(link[2]);
      if (!target) return <Fragment key={i}>{link[1]}</Fragment>;
      return target.internal ? (
        <Link key={i} to={target.href} className="font-semibold text-primary-ink underline">
          {link[1]}
        </Link>
      ) : (
        <a key={i} href={target.href} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold text-primary-ink underline">
          {link[1]}
        </a>
      );
    }
    return <Fragment key={i}>{part}</Fragment>;
  });
}
