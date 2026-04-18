import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { toast } from "sonner";

// Production Debugger: Capture and notify of any silent crashes
window.onerror = (message) => {
  console.error("Critical Launch Error:", message);
  if (typeof message === "string" && message.includes("Script error")) return;
  toast.error(`System Error: ${message}`);
};

createRoot(document.getElementById("root")!).render(<App />);
