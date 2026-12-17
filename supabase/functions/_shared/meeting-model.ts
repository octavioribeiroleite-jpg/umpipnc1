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
  let fallback = 'missing_key';
  const primary = 'gpt-4.1-mini-2025-04-14';
  let alias = false;
  for (const model of [primary, 'gpt-4.1-mini', 'gemini-3.1-flash-lite']) {
    if (model === 'gpt-4.1-mini' && !alias) continue;
    const provider = model.startsWith('gpt-') ? 'OpenAI' : 'Gemini';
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
                model,
                max_completion_tokens: limit,
                temperature: 0.25,
                store: false,
              }
            : { model, max_tokens: limit, reasoning_effort: 'minimal' }),
        }),
      });
    } catch (error) {
      fallback = error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'connection';
      continue;
    }
    if (!response.ok) {
      if (first) {
        const detail = await response.json().catch(() => null);
        const code = detail?.error?.code;
        alias = response.status === 404 || code === 'model_not_found';
        fallback =
          code === 'insufficient_quota' || code === 'billing_hard_limit_reached'
            ? 'quota'
            : response.status === 401
              ? 'invalid_key'
              : response.status === 403
                ? 'access'
                : response.status === 404
                  ? 'model'
                  : response.status === 429
                    ? 'rate_limit'
                    : response.status === 408
                      ? 'timeout'
                      : response.status >= 500
                        ? 'service'
                        : 'configuration';
        if (
          [401, 403, 404, 408, 429].includes(response.status) ||
          response.status >= 500 ||
          code === 'model_not_found'
        )
          continue;
      }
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
    return { provider, message: text.trim(), ...(!first ? { fallback } : {}) };
  }
  throw Error('unavailable');
}
