import { useLocation } from "react-router-dom";
import { useEffect } from "react";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-transparent backdrop-blur-sm relative z-20">
      <div className="text-center p-12 glass-card rounded-3xl shadow-soft max-w-sm">
        <h1 className="mb-4 text-7xl font-serif font-bold text-foreground/20">404</h1>
        <p className="mb-8 text-lg text-muted-foreground font-light tracking-tight">This coordinate does not exist in the Anthropod network.</p>
        <a href="/" className="px-6 py-2.5 bg-primary text-primary-foreground rounded-full text-sm font-medium transition-all hover:opacity-90 active:scale-95 inline-block">
          Return to Hub
        </a>
      </div>
    </div>
  );
};

export default NotFound;
