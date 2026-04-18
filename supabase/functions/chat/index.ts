// @ts-nocheck
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const SYSTEM_CHAT = `You are a sophisticated AI companion named Anthropod. Be helpful, thoughtful, honest. Use markdown. Keep responses well-structured with headings and lists when useful.`;

const SYSTEM_RESEARCH = `You are a Deep Research analyst. The user wants a thorough, multi-angle investigation of their question.

Produce a comprehensive research report using this exact structure:

## Executive Summary
2-3 sentences answering the question directly.

## Key Findings
Bulleted list of the 5-8 most important facts/insights.

## Detailed Analysis
Multiple sections (### subheadings) exploring different facets — context, mechanisms, perspectives, data, controversies, edge cases.

## Counterpoints & Limitations
Honestly note disagreements, unknowns, or limits of current knowledge.

## Practical Implications
What does this mean for the user / what should they do.

## Suggested Sources
List 5-10 authoritative sources (publications, organizations, key authors, landmark papers/books) the user can consult to verify and dig deeper. Format as: **Source Name** — what it covers.

Be exhaustive, balanced, and rigorous. Cite specific examples, numbers, and dates where possible. If information may be outdated, say so.`;

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { messages, mode = "chat" } = await req.json();
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const isResearch = mode === "research";
    const model = isResearch ? "google/gemini-2.5-pro" : "google/gemini-3-flash-preview";
    const system = isResearch ? SYSTEM_RESEARCH : SYSTEM_CHAT;

    const body: any = {
      model,
      messages: [{ role: "system", content: system }, ...messages],
      stream: true,
    };
    if (isResearch) {
      body.reasoning = { effort: "high" };
    }

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(
          JSON.stringify({ error: "Rate limits exceeded, please try again in a moment." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (response.status === 402) {
        return new Response(
          JSON.stringify({ error: "AI credits exhausted. Please add funds to your workspace." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      const t = await response.text();
      console.error("AI gateway error:", response.status, t);
      return new Response(JSON.stringify({ error: "AI gateway error" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(response.body, {
      headers: { ...corsHeaders, "Content-Type": "text/event-stream" },
    });
  } catch (e) {
    console.error("chat error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
