import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { toast } from "sonner";
import {
  Sparkles, Send, Plus, MessageSquare, Trash2, LogOut,
  Image as ImageIcon, Telescope, Loader2, Menu, X
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import SpiderwebBackground from "@/components/SpiderwebBackground";

type Mode = "chat" | "image" | "research";
type DBMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  image_url: string | null;
  mode: string;
  created_at: string;
};
type Conversation = { id: string; title: string; updated_at: string };

const CHAT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/chat`;
const IMAGE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate-image`;

export default function Chat() {
  const navigate = useNavigate();
  const { conversationId } = useParams<{ conversationId?: string }>();
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string>("");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<DBMessage[]>([]);
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<Mode>("chat");
  const [streaming, setStreaming] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auth guard
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) navigate("/auth", { replace: true });
      else {
        setUserId(session.user.id);
        setUserEmail(session.user.email || "");
      }
    });
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) navigate("/auth", { replace: true });
      else {
        setUserId(data.session.user.id);
        setUserEmail(data.session.user.email || "");
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [navigate]);

  // Load conversations
  const loadConversations = async () => {
    const { data, error } = await supabase
      .from("conversations")
      .select("id, title, updated_at")
      .order("updated_at", { ascending: false });
    if (error) console.error(error);
    else setConversations(data || []);
  };

  useEffect(() => {
    if (userId) loadConversations();
  }, [userId]);

  // Load messages for current conversation
  useEffect(() => {
    if (!conversationId) {
      setMessages([]);
      return;
    }
    supabase
      .from("messages")
      .select("*")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true })
      .then(({ data, error }) => {
        if (error) console.error(error);
        else setMessages((data || []) as DBMessage[]);
      });
  }, [conversationId]);

  // Auto scroll
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, streaming]);

  const ensureConversation = async (firstUserMsg: string): Promise<string> => {
    if (conversationId) return conversationId;
    const title = firstUserMsg.slice(0, 60) + (firstUserMsg.length > 60 ? "…" : "");
    const { data, error } = await supabase
      .from("conversations")
      .insert({ user_id: userId!, title })
      .select("id")
      .single();
    if (error) throw error;
    navigate(`/c/${data.id}`, { replace: true });
    return data.id;
  };

  const handleSend = async () => {
    const text = input.trim();
    if (!text || streaming || !userId) return;
    setInput("");
    setStreaming(true);

    try {
      const convId = await ensureConversation(text);

      // Insert user message
      const { data: userMsg, error: uErr } = await supabase
        .from("messages")
        .insert({
          conversation_id: convId,
          user_id: userId,
          role: "user",
          content: text,
          mode,
        })
        .select()
        .single();
      if (uErr) throw uErr;
      setMessages((prev) => [...prev, userMsg as DBMessage]);

      if (mode === "image") {
        const resp = await fetch(IMAGE_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
          },
          body: JSON.stringify({ prompt: text }),
        });
        if (resp.status === 429) throw new Error("Rate limited — try again soon.");
        if (resp.status === 402) throw new Error("AI credits exhausted. Add funds in Lovable workspace.");
        if (!resp.ok) throw new Error("Image generation failed");
        const payload = await resp.json();
        if (payload.error) throw new Error(payload.error);
        const { imageUrl } = payload;

        const { data: aMsg, error: aErr } = await supabase
          .from("messages")
          .insert({
            conversation_id: convId,
            user_id: userId,
            role: "assistant",
            content: `Generated image for: ${text}`,
            image_url: imageUrl,
            mode: "image",
          })
          .select()
          .single();
        if (aErr) throw aErr;
        setMessages((prev) => [...prev, aMsg as DBMessage]);
      } else {
        // Streaming chat / research
        const history = [...messages, userMsg as DBMessage].map((m) => ({
          role: m.role,
          content: m.content,
        }));

        const resp = await fetch(CHAT_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
          },
          body: JSON.stringify({ messages: history, mode }),
        });
        if (resp.status === 429) throw new Error("Rate limited — try again soon.");
        if (resp.status === 402) throw new Error("AI credits exhausted. Add funds in Lovable workspace.");
        if (!resp.ok || !resp.body) throw new Error("Chat failed");

        const tempId = `temp-${Date.now()}`;
        setMessages((prev) => [
          ...prev,
          {
            id: tempId,
            role: "assistant",
            content: "",
            image_url: null,
            mode,
            created_at: new Date().toISOString(),
          },
        ]);

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        let assistantText = "";
        let done = false;

        while (!done) {
          const { done: d, value } = await reader.read();
          if (d) break;
          buf += decoder.decode(value, { stream: true });
          let nl: number;
          while ((nl = buf.indexOf("\n")) !== -1) {
            let line = buf.slice(0, nl);
            buf = buf.slice(nl + 1);
            if (line.endsWith("\r")) line = line.slice(0, -1);
            if (!line || line.startsWith(":")) continue;
            if (!line.startsWith("data: ")) continue;
            const json = line.slice(6).trim();
            if (json === "[DONE]") { done = true; break; }
            try {
              const parsed = JSON.parse(json);
              const delta = parsed.choices?.[0]?.delta?.content;
              if (delta) {
                assistantText += delta;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === tempId ? { ...m, content: assistantText } : m
                  )
                );
              }
            } catch {
              buf = line + "\n" + buf;
              break;
            }
          }
        }

        // Persist assistant message
        const { data: aMsg, error: aErr } = await supabase
          .from("messages")
          .insert({
            conversation_id: convId,
            user_id: userId,
            role: "assistant",
            content: assistantText,
            mode,
          })
          .select()
          .single();
        if (aErr) throw aErr;
        setMessages((prev) =>
          prev.map((m) => (m.id === tempId ? (aMsg as DBMessage) : m))
        );
      }

      loadConversations();
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : "Something went wrong";
      toast.error(errorMessage);
    } finally {
      setStreaming(false);
    }
  };

  const handleNewChat = () => {
    navigate("/");
    setSidebarOpen(false);
  };

  const handleDeleteConversation = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const { error } = await supabase.from("conversations").delete().eq("id", id);
    if (error) toast.error("Could not delete");
    else {
      if (conversationId === id) navigate("/");
      loadConversations();
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    navigate("/auth", { replace: true });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="flex h-screen w-full bg-transparent text-foreground overflow-hidden opacity-100 relative z-10">
      {/* Dynamic Cursor Spiderweb */}
      <SpiderwebBackground />

      {/* Sidebar */}
      <aside className={`
        fixed md:static inset-y-0 left-0 z-40 w-[260px] bg-sidebar/40 backdrop-blur-2xl border-r border-sidebar-border
        flex flex-col transition-transform duration-200 glass-card md:bg-sidebar/40
        ${sidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}
      `}>
        <div className="p-4 flex items-center justify-between">
          <motion.div 
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            className="flex items-center gap-2"
          >
            <div className="w-8 h-8 rounded-lg bg-gradient-warm border border-white/10 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-primary-foreground" />
            </div>
            <span className="font-serif text-lg tracking-tight">Anthropod Chat</span>
          </motion.div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="md:hidden p-1 text-sidebar-foreground hover:text-foreground"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-3 pb-3">
          <Button
            onClick={handleNewChat}
            variant="outline"
            className="w-full justify-start gap-2 bg-sidebar-accent/50 border-sidebar-border hover-glow"
          >
            <Plus className="w-4 h-4" /> New chat
          </Button>
        </div>

        <ScrollArea className="flex-1 px-2">
          <div className="space-y-1 pb-2">
            <AnimatePresence mode="popLayout">
              {conversations.map((c, i) => (
                <motion.div
                  key={c.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ delay: i * 0.05 }}
                  onClick={() => { navigate(`/c/${c.id}`); setSidebarOpen(false); }}
                  className={`group w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-left transition-all duration-300 cursor-pointer
                    ${conversationId === c.id ? "bg-sidebar-accent text-foreground shadow-sm" : "text-sidebar-foreground hover:bg-sidebar-accent/40"}
                  `}
                >
                  <MessageSquare className="w-3.5 h-3.5 shrink-0 opacity-70" />
                  <span className="truncate flex-1">{c.title || "New chat"}</span>
                  <button
                    onClick={(e) => handleDeleteConversation(c.id, e)}
                    className="opacity-0 group-hover:opacity-100 transition p-0.5 hover:text-destructive active:scale-95"
                    aria-label="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
            {conversations.length === 0 && (
              <p className="text-xs text-muted-foreground px-3 py-2">No conversations yet</p>
            )}
          </div>
        </ScrollArea>

        <div className="p-3 border-t border-sidebar-border">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground truncate flex-1">{userEmail}</span>
            <button
              onClick={handleSignOut}
              className="p-1.5 rounded hover:bg-sidebar-accent text-sidebar-foreground"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="md:hidden fixed inset-0 bg-black/50 z-30"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Main */}
      <main className="flex-1 flex flex-col min-w-0 bg-transparent">
        <header className="md:hidden flex items-center gap-3 px-4 h-14 border-b border-border bg-background/40 backdrop-blur-md">
          <button onClick={() => setSidebarOpen(true)} aria-label="Open sidebar">
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-serif text-lg">Anthropod Chat</span>
        </header>

        <div ref={scrollRef} className="flex-1 overflow-y-auto">
          {messages.length === 0 ? (
            <motion.div 
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              className="h-full flex flex-col items-center justify-center px-4 text-center"
            >
              <div className="w-16 h-16 rounded-2xl bg-gradient-warm border border-white/10 flex items-center justify-center mb-6 shadow-soft">
                <Sparkles className="w-8 h-8 text-primary-foreground" />
              </div>
              <h1 className="font-serif text-4xl md:text-5xl mb-4 tracking-tight">How can I help today?</h1>
              <p className="text-muted-foreground max-w-md text-lg font-light leading-relaxed opacity-80">
                Chat freely, generate images, or run deep research with a sophisticated AI.
              </p>
            </motion.div>
          ) : (
            <div className="max-w-4xl mx-auto md:px-[15%] py-12 space-y-10">
              <AnimatePresence initial={false}>
                {messages.map((m) => (
                  <MessageBubble key={m.id} message={m} />
                ))}
              </AnimatePresence>
              {streaming && messages[messages.length - 1]?.role === "user" && (
                <motion.div 
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex items-center gap-3 text-muted-foreground text-sm px-12 italic font-light"
                >
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {mode === "image" ? "Generating cinematic vision..." : mode === "research" ? "Deep diving into data..." : "Synthesizing response..."}
                </motion.div>
              )}
            </div>
          )}
        </div>

        {/* Composer */}
        <div className="border-t border-border bg-background/20 backdrop-blur-xl">
          <div className="max-w-4xl mx-auto p-4 md:px-[15%] md:pt-6 md:pb-12">
            <div className="flex gap-2 mb-3 flex-wrap">
              <ModeChip active={mode === "chat"} onClick={() => setMode("chat")} icon={<MessageSquare className="w-3.5 h-3.5" />} label="Chat" />
              <ModeChip active={mode === "image"} onClick={() => setMode("image")} icon={<ImageIcon className="w-3.5 h-3.5" />} label="Image" />
              <ModeChip active={mode === "research"} onClick={() => setMode("research")} icon={<Telescope className="w-3.5 h-3.5" />} label="Deep research" />
            </div>
            <div className="relative rounded-2xl bg-card border border-border focus-within:border-primary/60 transition shadow-soft">
              <Textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder={
                  mode === "image" ? "Describe an image to generate..." :
                  mode === "research" ? "Ask a research question..." :
                  "Message Anthropod Chat..."
                }
                rows={1}
                className="resize-none border-0 bg-transparent focus-visible:ring-0 pr-12 max-h-48 min-h-[52px] py-3.5 text-base"
              />
              <Button
                onClick={handleSend}
                disabled={!input.trim() || streaming}
                size="icon"
                className="absolute right-2 bottom-2 h-9 w-9 rounded-xl bg-primary hover:opacity-90 text-primary-foreground"
                aria-label="Send"
              >
                {streaming ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground text-center mt-2">
              Anthropod AI · Free with included credits
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}

function ModeChip({
  active, onClick, icon, label,
}: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition border
        ${active
          ? "bg-accent text-accent-foreground border-primary/40"
          : "bg-card text-muted-foreground border-border hover:text-foreground"}
      `}
    >
      {icon} {label}
    </button>
  );
}

function MessageBubble({ message }: { message: DBMessage }) {
  const isUser = message.role === "user";
  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: "easeOut" }}
      className={`flex gap-6 items-start ${isUser ? "flex-row-reverse" : "flex-row"}`}
    >
      <div className={`w-9 h-9 rounded-lg shrink-0 flex items-center justify-center text-[10px] font-medium shadow-sm transition-transform hover:scale-105 active:scale-95
        ${isUser ? "bg-secondary/80 backdrop-blur-sm text-secondary-foreground border border-white/5" : "bg-primary text-primary-foreground"}
      `}>
        {isUser ? "U" : "A"}
      </div>
      <div className="flex-1 min-w-0">
        {message.image_url && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="relative overflow-hidden rounded-2xl mb-4 shadow-soft group"
          >
            <img
              src={message.image_url}
              alt="Generated"
              referrerPolicy="no-referrer"
              className="w-full h-auto object-cover transition-transform duration-700 group-hover:scale-110"
              loading="lazy"
            />
            <div className="absolute inset-0 ring-1 ring-inset ring-white/10 rounded-2xl" />
          </motion.div>
        )}
        <div className={`rounded-2xl p-4 transition-colors duration-500 ${isUser ? "bg-white/5" : "bg-black/20"} backdrop-blur-sm border border-white/5 hover:bg-white/[0.08]`}>
          {message.role === "assistant" ? (
            <div className="prose-chat text-[15.5px] leading-relaxed text-foreground/90 font-light selection:bg-white/10">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {message.content || "…"}
              </ReactMarkdown>
            </div>
          ) : (
            <p className="whitespace-pre-wrap text-[15.5px] leading-relaxed text-foreground font-medium">{message.content}</p>
          )}
        </div>
      </div>
    </motion.div>
  );
}
