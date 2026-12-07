import { RiskHighIcon, RiskPossibleIcon, RiskUnknownIcon } from "./icons.jsx";

/*
 * The three food-risk levels used everywhere in the product. Each level has its own colour, its own
 * icon SHAPE and its own words, so the level reads the same in greyscale, for colour-blind readers and
 * for screen readers. There is deliberately no "safe" level.
 *
 * Dish and ingredient records use "contains" / "may_contain"; AI answers use "high" / "possible" /
 * "unknown". riskFromLevel() maps the first onto the second.
 */
export const RISK = {
  high: {
    label: "High risk",
    short: "Contains",
    description: "Listed for this food, or stated by you. Expect it to be there.",
    Icon: RiskHighIcon,
    ink: "text-risk-high",
    tint: "bg-risk-high-bg",
    border: "border-risk-high",
    edge: "border-l-risk-high",
  },
  possible: {
    label: "Possible risk",
    short: "May contain",
    description: "Used in some recipes, as a substitute, or through shared pots and oil.",
    Icon: RiskPossibleIcon,
    ink: "text-risk-possible",
    tint: "bg-risk-possible-bg",
    border: "border-risk-possible",
    edge: "border-l-risk-possible",
  },
  unknown: {
    label: "Unknown",
    short: "Not known",
    description: "Not enough information to say either way. Unknown never means safe.",
    Icon: RiskUnknownIcon,
    ink: "text-risk-unknown",
    tint: "bg-risk-unknown-bg",
    border: "border-risk-unknown",
    edge: "border-l-risk-unknown",
  },
};

export const riskFromLevel = (level) => (level === "contains" ? "high" : level === "may_contain" ? "possible" : "unknown");

