import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route } from "react-router";
import { ThemeProvider } from "./ui";
import { Landing } from "./Landing";
import { AuthPages } from "./auth";
import "./style.css";
createRoot(document.getElementById("root")!).render(
  <ThemeProvider>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="*" element={<AuthPages />} />
      </Routes>
    </BrowserRouter>
  </ThemeProvider>,
);
