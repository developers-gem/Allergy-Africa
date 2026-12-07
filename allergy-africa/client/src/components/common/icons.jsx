import { cn } from "@/lib/utils.js";

/*
 * Small inline icon set (24×24 grid, stroke icons). Icons are always decorative: every one is paired
 * with visible or screen-reader text, so they carry aria-hidden. The three risk icons have different
 * SHAPES (octagon, triangle, circle) so the risk level can be told apart without colour.
 */
function Svg({ className, children, filled = false }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("size-4 shrink-0", className)}
    >
      {children}
    </svg>
  );
}

/** High risk: stop-sign octagon with an exclamation mark. */
export const RiskHighIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M8 2h8l6 6v8l-6 6H8l-6-6V8z" fill="currentColor" stroke="none" />
    <path d="M12 7v6" stroke="var(--icon-ink, white)" strokeWidth="2.5" />
    <path d="M12 16.5v.5" stroke="var(--icon-ink, white)" strokeWidth="2.5" />
  </Svg>
);

/** Possible risk: warning triangle with an exclamation mark. */
export const RiskPossibleIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
    <path d="M12 9v4M12 17h.01" />
  </Svg>
);

/** Unknown: dashed circle with a question mark. */
export const RiskUnknownIcon = ({ className }) => (
  <Svg className={className}>
    <circle cx="12" cy="12" r="10" strokeDasharray="3 2.5" />
    <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4M12 17h.01" />
  </Svg>
);

export const CheckIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M20 6 9 17l-5-5" />
  </Svg>
);
export const CircleIcon = ({ className }) => (
  <Svg className={className}>
    <circle cx="12" cy="12" r="9" />
  </Svg>
);
export const InfoIcon = ({ className }) => (
  <Svg className={className}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 16v-4M12 8h.01" />
  </Svg>
);
export const AlertIcon = ({ className }) => (
  <Svg className={className}>
    <circle cx="12" cy="12" r="10" />
    <path d="M12 8v4M12 16h.01" />
  </Svg>
);
export const SearchIcon = ({ className }) => (
  <Svg className={className}>
    <circle cx="11" cy="11" r="7" />
    <path d="m21 21-4.3-4.3" />
  </Svg>
);
export const InboxIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M22 12h-6l-2 3h-4l-2-3H2" />
    <path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.7 4H7.3a2 2 0 0 0-1.8 1.1z" />
  </Svg>
);
/** A bowl, for dishes without a photo. */
export const BowlIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M3 11h18a9 9 0 0 1-18 0z" />
    <path d="M8 7c0-1.5 1-2 1-3.5M12 7c0-1.5 1-2 1-3.5M16 7c0-1.5 1-2 1-3.5" />
  </Svg>
);
export const ArrowRightIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M5 12h14M13 5l7 7-7 7" />
  </Svg>
);
export const ShieldIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
  </Svg>
);
export const SparkIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" />
  </Svg>
);
export const ChatIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  </Svg>
);
export const GlobeIcon = ({ className }) => (
  <Svg className={className}>
    <circle cx="12" cy="12" r="10" />
    <path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20" />
  </Svg>
);
export const StoreIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M3 9 4.5 4h15L21 9M3 9v11h18V9M3 9h18M9 20v-6h6v6" />
  </Svg>
);
