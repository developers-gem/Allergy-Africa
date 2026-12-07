/** Wraps text in its language so screen readers pronounce Yoruba, Amharic … correctly. */
export function LangText({ lang, as = "span", children, ...rest }) {
  const Tag = as;
  return (
    <Tag lang={lang || undefined} {...rest}>
      {children}
    </Tag>
  );
}
