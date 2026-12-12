export function preprocessTextForExport(text: string, maskPii: boolean): string {
  if (!maskPii) return text;
  let masked = text.replace(/(?:\+98|0)?9\d{9}/g, '[شماره تلفن پنهان‌شده]');
  masked = masked.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[ایمیل پنهان‌شده]');
  masked = masked.replace(/\b\d{10}\b/g, '[کد پنهان‌شده]');
  return masked;
}

export function downloadTextFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseCsvToRows(csvText: string): Array<Record<string, string>> {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const splitCsvLine = (line: string): string[] => {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if ((ch === ',' || ch === '\t' || ch === ';') && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  };

  const headers = splitCsvLine(lines[0]);
  if (lines.length === 1) {
    return [{ text: headers.join(' ') }];
  }

  return lines.slice(1).map((line) => {
    const cells = splitCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = cells[idx] ?? '';
    });
    return row;
  });
}

export function exportDocumentsToCsv(
  docs: Array<{
    id: string;
    originalText: string;
    source: string;
    date: string;
    isDuplicate: boolean;
    isInvalid: boolean;
    sentiment: { label: string; confidence: number; isLowConfidence: boolean; engineUsed?: string };
    emotions: Array<{ emotion: string; score: number }>;
    aspects: Array<{ aspect: string; sentiment: string }>;
    topicName: string | null;
  }>,
  maskPii: boolean
): string {
  const esc = (v: unknown) => {
    const s = String(v ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };
  const header = [
    'شناسه',
    'متن',
    'منبع',
    'تاریخ',
    'تکراری',
    'نامعتبر',
    'قطبیت احساس',
    'ضریب اطمینان',
    'نیازمند بازبینی',
    'هیجان‌ها',
    'جنبه‌ها',
    'موضوع',
    'موتور تحلیل',
  ];

  const rows = docs.map((d) => [
    esc(d.id),
    esc(preprocessTextForExport(d.originalText, maskPii)),
    esc(d.source),
    esc(d.date),
    esc(d.isDuplicate ? 'بله' : 'خیر'),
    esc(d.isInvalid ? 'بله' : 'خیر'),
    esc(d.sentiment.label),
    esc(`${Math.round(d.sentiment.confidence * 100)}%`),
    esc(d.sentiment.isLowConfidence ? 'بله' : 'خیر'),
    esc(d.emotions.map((e) => `${e.emotion}(${Math.round(e.score * 100)}%)`).join(' | ')),
    esc(d.aspects.map((a) => `${a.aspect}:${a.sentiment}`).join(' | ')),
    esc(d.topicName ?? 'نامشخص'),
    esc(d.sentiment.engineUsed ?? 'موتور سبک'),
  ]);

  return '\uFEFF' + [header.map(esc).join(','), ...rows.map((r) => r.join(','))].join('\n');
}
