// Only the edge functions call this helper, after authorizing the database snapshot.
export async function meetingModel(system: string, content: string, review = false) {
  const limit = review ? 8000 : 4200;
  const messages = [
    { role: 'system', content: system },
    { role: 'user', content },
  ];
  const guidance = JSON.parse(content).guidance;
  if (guidance?.length)
    messages.push({
      role: 'user',
      content:
        'Pedidos de redação para aplicar agora. Confira um por um antes de responder. context é o trecho a que o pedido se refere. Preserve o formato de saída exigido, decisões e ressalvas. ' +
        JSON.stringify(guidance),
    });
  for (const provider of ['OpenAI', 'Gemini']) {
    const first = provider === 'OpenAI';
    const key = (
      first
        ? Deno.env.get('OPENAI_API_KEY')
        : Deno.env.get('GEMINI_API_KEY') || Deno.env.get('Gemini API Key')
    )?.trim();
    if (!key) continue;
    const url = first
      ? 'https://api.openai.com/v1/chat/completions'
      : 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        signal: AbortSignal.timeout(review ? 55000 : 35000),
        body: JSON.stringify({
          messages,
          ...(review ? { response_format: { type: 'json_object' } } : {}),
          ...(first
            ? {
                model: 'gpt-4.1-mini-2025-04-14',
                max_completion_tokens: limit,
                temperature: 0.25,
                store: false,
              }
            : { model: 'gemini-3.1-flash-lite', max_tokens: limit, reasoning_effort: 'minimal' }),
        }),
      });
    } catch {
      continue;
    }
    if (!response.ok) {
      if ([401, 403, 404, 408, 429].includes(response.status) || response.status >= 500) continue;
      throw Error('request');
    }
    const choice = (await response.json()).choices?.[0];
    const text = choice?.message?.content;
    if (
      choice?.message?.refusal ||
      ['length', 'content_filter'].includes(choice?.finish_reason) ||
      typeof text !== 'string' ||
      !text.trim()
    )
      throw Error('incomplete');
    return { provider, message: text.trim() };
  }
  throw Error('unavailable');
}
