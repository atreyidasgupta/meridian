import { Redis } from "@upstash/redis";

const redis = Redis.fromEnv();

export default async function handler(req, res) {
  // 1. Only allow POST requests
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { question } = req.body;

  // 2. Validate the input to prevent crashes
  if (!question || typeof question !== 'string') {
    return res.status(400).json({ error: 'A valid question string is required.' });
  }

  try {
    const key = "ask:" + question.toLowerCase().trim();
    const hit = await redis.get(key);
    
    // Cache hit
    if (hit) {
      return res.status(200).json({ text: hit });
    }

    // Cache miss - Fetch from Groq
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { 
        "Content-Type": "application/json", 
        Authorization: `Bearer ${process.env.GROQ_API_KEY}` 
      },
      body: JSON.stringify({ 
        model: "llama-3.1-8b-instant", 
        max_tokens: 400,
        messages: [
          { role: "system", content: "You are a concise astronomy guide. Answer in at most 4 sentences." }, 
          { role: "user", content: question }
        ] 
      })
    });

    // 3. Catch non-200 responses from Groq
    if (!r.ok) {
      throw new Error(`Groq API error: ${r.status}`);
    }

    const d = await r.json();
    const text = d.choices?.[0]?.message?.content?.trim() || "No answer.";
    
    // Store in cache for 30 days
    await redis.set(key, text, { ex: 60 * 60 * 24 * 30 });
    
    return res.status(200).json({ text });

  } catch (error) {
    // Log the error to your server console and return a safe message to the client
    console.error("API Route Error:", error);
    return res.status(500).json({ error: "Failed to generate an answer. Please try again." });
  }
}