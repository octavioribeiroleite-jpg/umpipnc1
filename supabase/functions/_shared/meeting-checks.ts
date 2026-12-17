// Only dates supported by an explicit planning year are expanded.
const monthsPT =
  'janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro'.split(' ');
const weekPT = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
];
const weekdayPattern = '(?:domingo|sábado|sabado|(?:segunda|ter[cç]a|quarta|quinta|sexta)(?:[- ]feira)?)';
const writtenDate = '(\\d{1,2}) de (' + monthsPT.join('|') + ')(?: de (20\\d{2}))?';
const normalizePT = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
const padded = (n: number) => String(n).padStart(2, '0');

export function meetingChecks(title: string, source: string) {
  const years = [...new Set((title || '').match(/\b20\d\d\b/g) || [])];
  const matches = years.length ? years : [...new Set(source.match(/\b20\d\d\b/g) || [])];
  const year = matches.length === 1 ? Number(matches[0]) : 0;
  const deferred: string[] = [];
  const reminders: string[] = [];
  const recurrenceDates: string[] = [];
  const sourceText = normalizePT(source);
  for (const match of source.matchAll(
    /(?:deixar|adiar|deixamos)\s+(?:[oa]\s+)?([^.,;!?\n]{2,75}?)\s+(?:para|pra)\s+(?:a\s+)?pr[oó]xima reuni[aã]o/giu,
  )) {
    const item = match[1].trim();
    if (!deferred.includes(item)) deferred.push(item);
  }
  const ordinals = ['primeir', 'segund', 'terceir', 'quart', 'quint'];
  const dayNames = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
  const ordinal = '(primeir[oa]|segund[oa]|terceir[oa]|quart[oa]|quint[oa]|[1-5][ºªo°]?)';
  const order = (s: string) => Number.parseInt(s) || ordinals.findIndex((n) => s.startsWith(n)) + 1;
  if (year) {
    const periods = [...sourceText.matchAll(new RegExp('\\b' + ordinal + '\\s*trimestre', 'g'))].map((m) =>
      order(m[1]),
    );
    if (periods.length && new Set(periods).size === 1 && periods[0] <= 4) {
      const q = periods[0];
      for (const m of sourceText.matchAll(
        new RegExp('\\b' + ordinal + '\\s+(' + dayNames.join('|') + ')\\b', 'g'),
      )) {
        const weekday = dayNames.indexOf(m[2]);
        const list: string[] = [];
        for (let month = (q - 1) * 3; month < q * 3; month++) {
          const day =
            1 + ((weekday + 7 - new Date(Date.UTC(year, month, 1)).getUTCDay()) % 7) + 7 * (order(m[1]) - 1);
          if (new Date(Date.UTC(year, month, day)).getUTCMonth() === month)
            list.push(padded(day) + '/' + padded(month + 1) + '/' + year);
        }
        if (list.length)
          recurrenceDates.push(
            order(m[1]) +
              (weekday === 0 || weekday === 6 ? 'º ' : 'ª ') +
              weekPT[weekday] +
              ' do mês — ' +
              list.join(', '),
          );
      }
    }
    for (const line of source.split('\n')) {
      const first = line.match(new RegExp(writtenDate, 'iu'));
      if (!first) continue;
      const month = monthsPT.indexOf(first[2].toLowerCase()) + 1;
      const options = [...line.matchAll(/plano\s+([A-D])\s*[,—:–-]?\s*(?:dia\s+)?(\d{1,2})(?!\d)/giu)];
      if (!options.length) continue;
      const plans = new Map<string, number>();
      if (!options.some((x) => x[1].toUpperCase() === 'A') && (first.index ?? 0) < (options[0].index ?? 0))
        plans.set('A', Number(first[1]));
      for (const option of options) plans.set(option[1].toUpperCase(), Number(option[2]));
      const labels = [...plans].sort().flatMap(([name, day]) => {
        const date = new Date(Date.UTC(Number(first[3]) || year, month - 1, day));
        if (date.getUTCMonth() !== month - 1) return [];
        return [
          'Plano ' +
            name +
            ' — ' +
            padded(day) +
            '/' +
            padded(month) +
            '/' +
            date.getUTCFullYear() +
            ' (' +
            weekPT[date.getUTCDay()] +
            ')',
        ];
      });
      if (labels.length > 1) reminders.push(labels.join(' · '));
    }
  }
  return { year, deferred, recurrenceDates: [...new Set(recurrenceDates)], reminders };
}

export function checkMeetingText(text: string, checks: ReturnType<typeof meetingChecks>) {
  const datePattern = new RegExp(
    '(?:\\b(' +
      weekdayPattern +
      ')[, ]+)?\\b(?:' +
      writtenDate +
      '|(\\d{1,2})/(\\d{1,2})(?:/(20\\d{2}))?)(?:\\s*\\((' +
      weekdayPattern +
      ')\\))?',
    'giu',
  );
  let output = text.replace(datePattern, (original, prior, day, name, y, d, m, yy, after) => {
    const year = Number(y || yy) || checks.year;
    if (!year || (!prior && !after)) return original;
    const month = name ? monthsPT.indexOf(name.toLowerCase()) : Number(m) - 1;
    const date = new Date(Date.UTC(year, month, Number(day || d)));
    if (date.getUTCMonth() !== month) return original;
    const weekday = weekPT[date.getUTCDay()];
    return original.replace(new RegExp(weekdayPattern, 'giu'), weekday);
  });
  const extra: string[] = [];
  for (const topic of checks.deferred) {
    const term = normalizePT(topic);
    const clean = (value: string) => normalizePT(value).replace(/[*_]/g, '');
    const mentions = (value: string) =>
      (' ' + clean(value).replace(/[^a-z0-9]+/g, ' ') + ' ').includes(
        ' ' + term.replace(/[^a-z0-9]+/g, ' ') + ' ',
      );
    let found = false;
    output = output
      .split('\n')
      .map((line) => {
        const normalized = normalizePT(line);
        if (!mentions(normalized) || /^\*[^*]+\*$/.test(line.trim())) return line;
        return line
          .split(/(?<=[.!?])\s+/)
          .map((sentence) => {
            if (!mentions(sentence)) return sentence;
            if (/adiad|proxima reuniao|postergad/.test(clean(sentence))) {
              found = true;
              return sentence;
            }
            // Keep explanatory context. Correct only recommendations to implement it.
            if (
              !/implementar|realizar|iniciar|organizar|lancar|comecar|propo|decidimos|vamos fazer|sugeri/.test(
                clean(sentence),
              )
            )
              return sentence;
            if (found) return '';
            found = true;
            return (
              topic.charAt(0).toUpperCase() + topic.slice(1) + ' — assunto adiado para a próxima reunião.'
            );
          })
          .filter(Boolean)
          .join(' ');
      })
      .join('\n');
    if (!found) extra.push(topic + ' — adiado para a próxima reunião.');
  }
  {
    const missing = [...checks.recurrenceDates, ...checks.reminders].filter(
      (row) => !row.match(/\d\d\/\d\d\/20\d\d/g)?.every((date) => output.includes(date)),
    );
    if (missing.length)
      output += '\n\n*Datas previstas para conferir*\n' + missing.map((row) => '• ' + row).join('\n');
    if (extra.length) output += '\n\n*Para a próxima reunião*\n' + extra.map((row) => '• ' + row).join('\n');
  }
  return output.trim();
}
