import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";
import { Sparkles } from "lucide-react";
import SpiderwebBackground from "@/components/SpiderwebBackground";

export default function Auth() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const isMissingConfig = !import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

  useEffect(() => {
    if (isMissingConfig) return;
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate("/", { replace: true });
    });
  }, [navigate, isMissingConfig]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === "signup") {
        const redirectUrl = `${window.location.origin}/`;
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: redirectUrl },
        });
        if (error) throw error;
        toast.success("Account created! Check your email to verify, then sign in.");
        setMode("signin");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        navigate("/", { replace: true });
      }
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : "Something went wrong";
      toast.error(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center px-4 bg-transparent backdrop-blur-[2px] opacity-100 relative z-20">
      <SpiderwebBackground />
      <Card className="w-full max-w-md p-8 glass-card shadow-soft relative z-30">
        <div className="flex flex-col items-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-gradient-warm border border-white/10 flex items-center justify-center mb-4">
            <Sparkles className="w-7 h-7 text-primary-foreground" />
          </div>
          <h1 className="font-serif text-3xl text-foreground tracking-tight">
            {mode === "signin" ? "Welcome back" : "Create account"}
          </h1>
          <p className="text-sm text-muted-foreground mt-2 font-light">
            Unlimited chats, images & deep research
          </p>
        </div>

        {isMissingConfig ? (
          <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-sm text-center leading-relaxed">
            <p className="font-semibold mb-1 uppercase tracking-wider text-[11px]">Configuration Required</p>
            Please add your <code className="bg-destructive/5 px-1 rounded">VITE_SUPABASE_URL</code> and <code className="bg-destructive/5 px-1 rounded">VITE_SUPABASE_PUBLISHABLE_KEY</code> to your Vercel Environment Variables.
          </div>
        ) : (
          <>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email" className="text-xs uppercase tracking-widest text-muted-foreground">Email</Label>
                <Input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="bg-white/5 border-white/10 focus:border-white/30 transition-all h-11"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password" title="password label" className="text-xs uppercase tracking-widest text-muted-foreground">Password</Label>
                <Input
                  id="password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="bg-white/5 border-white/10 focus:border-white/30 transition-all h-11"
                />
              </div>
              <Button type="submit" disabled={loading} className="w-full bg-primary hover:opacity-90 text-primary-foreground h-11 font-medium transition-all hover:scale-[1.02] active:scale-[0.98]">
                {loading ? "Loading..." : mode === "signin" ? "Sign in" : "Sign up"}
              </Button>
            </form>

            <button
              onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
              className="w-full mt-6 text-sm text-muted-foreground hover:text-foreground transition-colors font-light"
            >
              {mode === "signin" ? "Need an account? Sign up" : "Have an account? Sign in"}
            </button>
          </>
        )}
      </Card>
    </div>
  );
}
