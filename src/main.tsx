import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { toast } from "sonner";

// Production Debugger: Capture and notify of any silent crashes
window.onerror = (message, source, lineno, colno, error) => {
  const errorMsg = `Critical Launch Error: ${message} at ${source}:${lineno}:${colno}. Error: ${error}`;
  console.error(errorMsg);
  
  if (typeof message === "string" && message.includes("Script error")) return;
  
  // Last resort: Alert if toast is not yet mounted
  if (process.env.NODE_ENV === 'production') {
    alert("SYSTEM ALERT: The application failed to launch. Checking logs recommended. Root cause: " + message);
  }
  
  try {
    toast.error(`System Error: ${message}`);
  } catch (e) {
    console.error("Toast failed:", e);
  }
};

try {
  const rootElement = document.getElementById("root");
  if (!rootElement) throw new Error("Root element not found");
  createRoot(rootElement).render(<App />);
} catch (error) {
  console.error("Failed to render:", error);
  if (process.env.NODE_ENV === 'production') {
    alert("CRITICAL MOUNT FAILURE: " + (error instanceof Error ? error.message : "Undefined error"));
  }
}
