import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Global tokens and base styles first, so component stylesheets (imported by
// the components below) win ties in the cascade.
import "./styles/app.css";
import "./styles/fonts.css";
import App from "./App";
import "./automation";
import { restoreAgents } from "./components/AgentsSection";
import { installTooltips } from "./components/tooltip";
import { restoreQueue } from "./state/exportQueue";
import { runHeadlessIfAsked } from "./state/headless";
import { loadBundledFonts, loadSavedFonts } from "./state/fonts";
import { installLockNotice } from "./state/lockNotice";

installTooltips();
installLockNotice();
void restoreAgents();
// Nothing is drawn before the app's own fonts are here: a canvas draws the
// fallback face instead and says nothing (ADR-153).
const bundled = loadBundledFonts();
// A headless render draws titles in imported fonts too.
void Promise.all([bundled, loadSavedFonts()]).finally(async () => {
  if (!(await runHeadlessIfAsked())) await restoreQueue();
});

void bundled.then(() =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);
