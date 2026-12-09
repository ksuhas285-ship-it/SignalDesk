export interface ChatMessage {
    role: 'system' | 'user';
    content: string;
  }
  
  export async function callStructuredLLM<T>(
    messages: ChatMessage[],
    fallbackFn: () => T
  ): Promise<{ data: T; mode: 'live' | 'safe' }> {
    const apiKey = process.env.LLM_API_KEY?.trim();
    if (!apiKey) {
      return { data: fallbackFn(), mode: 'safe' };
    }
  
    const baseUrl = (process.env.LLM_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/$/, '');
    const model = process.env.LLM_MODEL || 'llama-3.3-70b-versatile';
  
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 14000);
  
      const resp = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.15,
          response_format: { type: 'json_object' },
          messages,
        }),
        signal: controller.signal,
      });
  
      clearTimeout(timer);
  
      if (!resp.ok) {
        return { data: fallbackFn(), mode: 'safe' };
      }
  
      const json = await resp.json();
      const rawContent: string = json?.choices?.[0]?.message?.content ?? '';
      const parsed = JSON.parse(rawContent) as T;
      return { data: parsed, mode: 'live' };
    } catch {
      return { data: fallbackFn(), mode: 'safe' };
    }
  }