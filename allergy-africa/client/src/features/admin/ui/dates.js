const iso = (d) => d.toISOString().slice(0, 10);
/** The UTC date n days ago, as YYYY-MM-DD. */
export const daysAgo = (n) => iso(new Date(Date.now() - n * 86_400_000));
/** Today's UTC date, as YYYY-MM-DD. */
export const today = () => iso(new Date());
