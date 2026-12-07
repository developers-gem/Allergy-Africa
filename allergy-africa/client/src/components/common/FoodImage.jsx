import { cn } from "@/lib/utils.js";
import { BowlIcon } from "./icons.jsx";

/**
 * Photo of a dish, ingredient or vendor, uploaded by our editors or the vendor. Lazy-loaded, fixed
 * aspect ratio so the layout doesn't jump, and the alt text written by whoever uploaded it.
 *
 * Without a photo it shows a plain patterned panel (decorative, hidden from screen readers) rather
 * than a stock picture: a stock photo would suggest what this particular dish looks like or contains.
 */
export function FoodImage({ image, className, aspect = "aspect-[16/9]", priority = false, sizes, showCredit = false }) {
  if (!image?.url) {
    return (
      <div aria-hidden="true" className={cn("pattern-soft flex items-center justify-center text-primary/40", aspect, className)}>
        <BowlIcon className="size-10" />
      </div>
    );
  }
  return (
    <figure className={cn("relative overflow-hidden bg-muted", aspect, className)}>
      <img
        src={image.url}
        alt={image.alt ?? ""}
        width={image.width ?? undefined}
        height={image.height ?? undefined}
        sizes={sizes}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        className="size-full object-cover"
      />
      {showCredit && image.credit && (
        <figcaption className="absolute bottom-0 right-0 rounded-tl-lg bg-foreground/70 px-2 py-0.5 text-[11px] text-background">
          {image.credit}
          {image.license && ` · ${image.license}`}
        </figcaption>
      )}
    </figure>
  );
}
