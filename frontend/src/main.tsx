import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { aplicarCalma, preferenciasSalvas } from "./treino/preferencias";
import "./estilos.css";

aplicarCalma(preferenciasSalvas());
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
