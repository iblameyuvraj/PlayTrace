import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { EdgeOverlay } from "./components/overlay/EdgeOverlay";
import "./index.css";

const isOverlay = window.location.hash === "#overlay";

if (isOverlay) {
  document.documentElement.classList.add("overlay-window");
  document.body.classList.add("overlay-window");
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>{isOverlay ? <EdgeOverlay /> : <App />}</StrictMode>,
);
