import { StrictMode, Suspense, lazy, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import Landing from "./landing/Landing";

const Studio = lazy(() => import("./studio/Studio"));

function App() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const on = () => setPath(location.pathname);
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);
  useEffect(() => { document.title = path.startsWith("/studio") ? "GoodFurn Studio" : "GoodFurn — Anybody can make furniture. Now."; }, [path]);
  if (path.startsWith("/studio")) return <Suspense fallback={<div className="boot">Opening the workshop…</div>}><Studio /></Suspense>;
  return <Landing />;
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
