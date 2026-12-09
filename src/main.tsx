import React from "react";
import ReactDOM from "react-dom/client";
import { AccountRoot } from "./features/account/AccountRoot";
import "./app/styles.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AccountRoot />
  </React.StrictMode>,
);
