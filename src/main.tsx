import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./index.css";
import { startTheme } from "./ui/theme";
import { watchForUpdates } from "./update";

startTheme();
watchForUpdates();
// Ask the browser not to clear this site's data when space runs low.
void navigator.storage?.persist?.();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
