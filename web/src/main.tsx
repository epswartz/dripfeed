import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { createApiClient } from "./api";
import { AppProvider } from "./state/AppContext";
import "./styles/app.css";

void createApiClient().then((api) => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <AppProvider api={api}>
        <App />
      </AppProvider>
    </StrictMode>,
  );
});
