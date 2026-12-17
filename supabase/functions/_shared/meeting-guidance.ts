// Keep factual asides such as "(sábado às 15h)" in the record.
const directive =
  /^(?:ia\s*:|(?:por favor[, ]+)?(?:resuma|resumir|destaque|destacar|coloque|colocar|coloca|inclua|incluir|faça|fazer|faz|escreva|escrever|reescreva|explique|explicar|organize|organizar|retire|tirar|tire|remova|omita|use|usar|deixe|deixar|separe|simplifique|mencione|acrescente|adicione|corrija|troque|formate|agrupe|evite|considere|enfatize|quero que|não (?:inclua|cite|coloque|mencione|mostre|publique|escreva|use|fale|esqueça|identifique)|sem nomes|em tópicos|mais curto|menos formal)(?=[\s,:.!?]|$))/iu;

export function meetingGuidance(blocks: string[]) {
  const entries: string[] = [];
  const guidance: { block: number; text: string }[] = [];
  for (const block of blocks) {
    let depth = 0,
      start = 0,
      cursor = 0,
      body = '';
    for (const token of block.matchAll(/[()]/g)) {
      const i = token.index!;
      if (token[0] === '(') {
        if (depth++ === 0) start = i;
      } else if (depth > 0 && --depth === 0) {
        const value = block.slice(start + 1, i).trim();
        if (!directive.test(value)) continue;
        const text = value.replace(/^ia\s*:\s*/iu, '').trim();
        if (text) guidance.push({ block: entries.length, text });
        body += block.slice(cursor, start);
        cursor = i + 1;
      }
    }
    const end = depth && directive.test(block.slice(start + 1).trim()) ? start : block.length;
    entries.push((body + block.slice(cursor, end)).trim());
  }
  return { entries, guidance };
}
