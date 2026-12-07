import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.jsx";
// Fonts are bundled with the app rather than loaded from Google Fonts: no third-party requests
// (readers' IP addresses aren't shared) and a stricter Content-Security-Policy.
import "@fontsource/fraunces/500.css";
import "@fontsource/fraunces/700.css";
import "@fontsource/manrope/400.css";
import "@fontsource/manrope/600.css";
import "./styles.css";
import { initMonitoring } from "./lib/monitoring.js";

initMonitoring();

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
