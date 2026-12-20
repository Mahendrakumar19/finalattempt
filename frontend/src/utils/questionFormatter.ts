 /**
 * Auto-formats "Match List-I with List-II" (and Hindi सूची-I, सूची-II / Match the following)
 * text blocks into clean, responsive side-by-side 2-column HTML Tables.
 */
export function formatMatchListsInText(input: string): string {
  if (!input || typeof input !== 'string') return '';
  if (input.includes('<table') || input.includes('class="match-list-container"')) {
    if (/<td[^>]*>[\s\S]*?<\/td>/i.test(input) || /<tbody[^>]*>[\s\S]*?<\/tbody>/i.test(input)) {
      return input;
    }
  }

  const hasExplicitList1 = /(?:List[\s\-_]*I\b|List[\s\-_]*1\b|Column[\s\-_]*A\b|Column[\s\-_]*I\b|Column[\s\-_]*1\b|सूची[\s\-_]*I\b|सूची[\s\-_]*1\b)/i.test(input);
  const hasExplicitList2 = /(?:List[\s\-_]*II\b|List[\s\-_]*2\b|Column[\s\-_]*B\b|Column[\s\-_]*II\b|Column[\s\-_]*2\b|सूची[\s\-_]*II\b|सूची[\s\-_]*2\b)/i.test(input);
  const hasMatchKeyword = /(?:Match List|Match the following|सुमेलित|मिलान|जोड़ी|Column[\s\-_]*[AB]|सूची[\s\-_]*[I1II2])/i.test(input);
  const hasExplicitHeaders = hasExplicitList1 || hasExplicitList2 || hasMatchKeyword || input.includes('|');

  if (!hasExplicitHeaders && !input.includes('|')) {
    return input;
  }

  const rawLines = input.split('\n').map(l => l.trim()).filter(Boolean);
  const promptLines: string[] = [];
  const leftItems: string[] = [];
  const rightItems: string[] = [];
  let footerText = '';
  let headerLeft = 'List-I';
  let headerRight = 'List-II';

  for (const line of rawLines) {
    if (/^\s*\|?\s*(?::?-+:?\s*\|)+\s*(?::?-+:?\s*)?\|?\s*$/.test(line)) continue;

    if (/^(?:Codes?|ूट|कूट|कोड)\s*[\:\-\s]*/i.test(line)) {
      footerText = line;
      continue;
    }

    const inlinePair = line.match(/^[ \t]*([A-Ea-eक-ङ])[\.\:\)\-–—]+[ \t]*(.+?)[ \t]{2,}([1-5]|[IVX]+)[\.\:\)\-–—]+[ \t]*(.+)$/i) ||
                       line.match(/^[ \t]*([A-Ea-eक-ङ])[\.\:\)\-–—]+[ \t]*(.+?)[ \t]+([1-5]|[IVX]+)[\.\:\)\-–—]+[ \t]*(.+)$/i);
    
    if (inlinePair && !line.startsWith('Code') && !line.startsWith('कोड') && !line.startsWith('कूट') && !line.includes('Match') && !line.includes('सूची-I') && !line.includes('सूची-II') && !line.includes('List-I') && !line.includes('List-II')) {
      leftItems.push(`${inlinePair[1].toUpperCase()}. ${inlinePair[2].trim()}`);
      rightItems.push(`${inlinePair[3]}. ${inlinePair[4].trim()}`);
      continue;
    }

    // Check if line contains a standalone left item (A, B, C, D, E) vs right item (1, 2, 3, 4, 5 / I, II, III)
    const isLeftItem = /^[ \t]*([A-Ea-eक-ङ])[\.\:\)\-–—]+[ \t]*/i.test(line);
    const isRightItem = !isLeftItem && /^[ \t]*([1-5]|[IVX]+)[\.\:\)\-–—]+[ \t]*/i.test(line);

    if (isLeftItem) {
      leftItems.push(line);
      continue;
    } else if (isRightItem) {
      rightItems.push(line);
      continue;
    }

    const list2Regex = /(?:List[\s\-_]*II\b|List[\s\-_]*2\b|Column[\s\-_]*B\b|Column[\s\-_]*II\b|Column[\s\-_]*2\b|सूची[\s\-_]*II\b|सूची[\s\-_]*2\b)/i;
    const list1Regex = /(?:List[\s\-_]*I\b|List[\s\-_]*1\b|Column[\s\-_]*A\b|Column[\s\-_]*I\b|Column[\s\-_]*1\b|सूची[\s\-_]*I\b|सूची[\s\-_]*1\b)/i;

    const isList1Head = list1Regex.test(line);
    const isList2Head = !isList1Head && list2Regex.test(line);

    if (isList1Head || isList2Head) {
      if (isList1Head) {
        // If line contains intro prompt before header (e.g., "Match List-I with List-II"), split intro text out
        const list1Match = list1Regex.exec(line);
        if (list1Match && list1Match.index > 0) {
          const intro = line.substring(0, list1Match.index).trim();
          if (intro) promptLines.push(intro);
          const headerPart = line.substring(list1Match.index).trim();
          const list2Match = list2Regex.exec(headerPart);
          if (list2Match && list2Match.index > 0) {
            headerLeft = headerPart.substring(0, list2Match.index).trim().replace(/^\|+|\|+$/g, '');
            headerRight = headerPart.substring(list2Match.index).trim().replace(/^\|+|\|+$/g, '');
          } else {
            headerLeft = headerPart.replace(/^\|+|\|+$/g, '');
          }
        } else {
          const list2Match = list2Regex.exec(line);
          if (list2Match && list2Match.index > 0) {
            headerLeft = line.substring(0, list2Match.index).trim().replace(/^\|+|\|+$/g, '');
            headerRight = line.substring(list2Match.index).trim().replace(/^\|+|\|+$/g, '');
          } else {
            headerLeft = line.trim().replace(/^\|+|\|+$/g, '');
          }
        }
        continue;
      }

      if (isList2Head) {
        headerRight = line.trim().replace(/^\|+|\|+$/g, '');
        continue;
      }
    }

    if (line.includes('|')) {
      const parts = line.split('|').map(s => s.trim()).filter(Boolean);
      if (parts.length >= 2) {
        if (/List[\s\-_]*I|सूची[\s\-_]*I/i.test(parts[0])) {
          headerLeft = parts[0];
          headerRight = parts[1];
        } else {
          leftItems.push(parts[0]);
          rightItems.push(parts[1]);
        }
        continue;
      }
    }

    if (leftItems.length === 0 && rightItems.length === 0) {
      promptLines.push(line);
    }
  }

  if (!hasExplicitHeaders) {
    if (leftItems.length === 0 || rightItems.length === 0) {
      return input;
    }
  }

  const maxRows = Math.max(leftItems.length, rightItems.length);
  if (maxRows === 0) return input;

  let tableHtml = `<div class="match-list-container my-3 overflow-x-auto">`;
  if (promptLines.length > 0) {
    tableHtml += `<p class="mb-2 font-bold leading-relaxed">${promptLines.join(' ')}</p>`;
  }
  tableHtml += `<table class="w-full text-xs sm:text-sm border-collapse rounded-xl overflow-hidden border border-amber-500/30 my-2">`;
  tableHtml += `<thead><tr class="bg-amber-500/20 border-b border-amber-500/30 font-extrabold">`;
  tableHtml += `<th class="p-2.5 sm:p-3 text-left border-r border-amber-500/30 w-1/2">${headerLeft}</th>`;
  tableHtml += `<th class="p-2.5 sm:p-3 text-left w-1/2">${headerRight}</th>`;
  tableHtml += `</tr></thead><tbody class="divide-y divide-amber-500/20">`;

  for (let r = 0; r < maxRows; r++) {
    const lText = leftItems[r] || '';
    const rText = rightItems[r] || '';
    tableHtml += `<tr>`;
    tableHtml += `<td class="p-2.5 sm:p-3 border-r border-amber-500/20 font-medium align-top leading-relaxed">${lText}</td>`;
    tableHtml += `<td class="p-2.5 sm:p-3 font-medium align-top leading-relaxed">${rText}</td>`;
    tableHtml += `</tr>`;
  }

  tableHtml += `</tbody></table>`;

  if (footerText) {
    tableHtml += `<p class="font-mono font-bold text-xs tracking-wider text-slate-600 dark:text-slate-300 mt-2 pl-1">${footerText}</p>`;
  }

  tableHtml += `</div>`;

  return tableHtml;
}

/**
 * Generic Markdown Table parser. Converts raw Markdown tables (| header1 | header2 |\n|---|---|\n| cell1 | cell2 |)
 * into clean, responsive HTML tables.
 */
export function parseMarkdownTables(input: string): string {
  if (!input || typeof input !== 'string') return '';
  if (input.includes('<table') || input.includes('match-list-container')) return input;
  if (!input.includes('|')) return input;

  const lines = input.split('\n');
  const resultLines: string[] = [];
  let inTable = false;
  let tableHeader: string[] = [];
  let tableRows: string[][] = [];

  const flushTable = () => {
    if (tableRows.length === 0 && tableHeader.length === 0) return;
    let html = `<div class="match-list-container my-3 overflow-x-auto">`;
    html += `<table class="w-full text-xs sm:text-sm border-collapse rounded-xl overflow-hidden border border-[var(--card-border)] my-2">`;

    if (tableHeader.length > 0) {
      html += `<thead><tr class="bg-slate-100 dark:bg-slate-800 border-b border-[var(--card-border)] font-bold text-[var(--text-color)]">`;
      tableHeader.forEach((h, idx) => {
        const borderRight = idx < tableHeader.length - 1 ? 'border-r border-[var(--card-border)]' : '';
        html += `<th class="p-2.5 sm:p-3 text-left ${borderRight}">${h}</th>`;
      });
      html += `</tr></thead>`;
    }

    html += `<tbody class="divide-y divide-[var(--card-border)] text-[var(--text-color)]">`;
    tableRows.forEach(row => {
      html += `<tr>`;
      row.forEach((cell, idx) => {
        const borderRight = idx < row.length - 1 ? 'border-r border-[var(--card-border)]' : '';
        html += `<td class="p-2.5 sm:p-3 align-top font-medium ${borderRight}">${cell}</td>`;
      });
      html += `</tr>`;
    });
    html += `</tbody></table></div>`;

    resultLines.push(html);
    tableHeader = [];
    tableRows = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const isPipeLine = trimmed.includes('|');
    const isSeparatorLine = /^\s*\|?\s*(?::?-+:?\s*\|)+\s*(?::?-+:?\s*)?\|?\s*$/.test(trimmed);

    if (isSeparatorLine) {
      continue;
    }

    if (isPipeLine) {
      const parts = trimmed.split('|').map(s => s.trim());
      if (trimmed.startsWith('|')) parts.shift();
      if (trimmed.endsWith('|')) parts.pop();

      if (parts.length >= 2) {
        if (!inTable) {
          inTable = true;
          tableHeader = parts;
        } else {
          tableRows.push(parts);
        }
        continue;
      }
    }

    if (inTable) {
      flushTable();
      inTable = false;
    }

    resultLines.push(line);
  }

  if (inTable) {
    flushTable();
  }

  return resultLines.join('\n');
}

/**
 * Strips HTML markup tags and returns plain readable text for textareas/inputs.
 */
export function stripHtmlTags(input: string): string {
  if (!input || typeof input !== 'string') return '';
  if (!input.includes('<')) return input;
  return input
    .replace(/<th[^>]*>(.*?)<\/th>/gi, '$1 | ')
    .replace(/<td[^>]*>(.*?)<\/td>/gi, '$1 | ')
    .replace(/<\/tr>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

/**
 * Auto-formats Assertion and Reason (अभिकथन (A) और कारण (R))
 * blocks into authentic civil service exam cards with prominent badges.
 */
export function formatAssertionReasonInText(input: string): string {
  if (!input || typeof input !== 'string') return '';
  if (input.includes('assertion-reason-container')) return input;

  const hasAssertion = /(?:अभिकथन\s*(?:\([Aa1]\)|[Aa1])?|Assertion\s*(?:\([Aa1]\)|[Aa1])?)\s*[:\-]/i.test(input);
  const hasReason = /(?:कारण\s*(?:\([Rr]\)|[Rr])?|Reason\s*(?:\([Rr]\)|[Rr])?)\s*[:\-]/i.test(input);

  if (!hasAssertion && !hasReason) return input;

  // Regex to extract Intro prompt, Assertion, Reason, and bottom Code instruction if present
  const regex = /([\s\S]*?)(?:^|\n|\r)\s*(अभिकथन\s*(?:\([Aa1]\)|[Aa1])?|Assertion\s*(?:\([Aa1]\)|[Aa1])?)\s*[:\-]\s*([\s\S]+?)(?=(?:^|\n|\r)\s*(?:कारण\s*(?:\([Rr]\)|[Rr])?|Reason\s*(?:\([Rr]\)|[Rr])?)\s*[:\-])(?:^|\n|\r)\s*(कारण\s*(?:\([Rr]\)|[Rr])?|Reason\s*(?:\([Rr]\)|[Rr])?)\s*[:\-]\s*([\s\S]+?)(?=(?:^|\n|\r)\s*(?:नीचे दिए गए कूट|दिए गए कूट|कूट|Codes?|Select the correct answer|Choose the correct answer|$))/i;

  const match = regex.exec(input);
  if (!match) return input;

  const introText = match[1]?.trim() || '';
  const assertionLabel = match[2]?.trim() || 'अभिकथन (A)';
  const assertionText = match[3]?.trim() || '';
  const reasonLabel = match[4]?.trim() || 'कारण (R)';
  const rest = input.substring(match.index + match[0].length).trim();

  let codeInstruction = '';
  if (rest) {
    codeInstruction = rest;
  }

  let html = `<div class="assertion-reason-container my-3 space-y-3">`;
  if (introText) {
    html += `<p class="font-bold leading-relaxed mb-2">${introText}</p>`;
  }

  // Assertion Card
  html += `<div class="assertion-reason-card p-3.5 sm:p-4 rounded-xl border border-blue-900/30 bg-blue-50/50 dark:bg-blue-950/20 text-slate-900 dark:text-blue-50 space-y-1">`;
  html += `<div class="flex items-start gap-2.5">`;
  html += `<span class="assertion-badge-a inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-black bg-blue-950 text-white shrink-0 tracking-wide">${assertionLabel}</span>`;
  html += `<span class="font-semibold text-sm sm:text-base leading-relaxed">${assertionText}</span>`;
  html += `</div></div>`;

  // Reason Card
  html += `<div class="assertion-reason-card p-3.5 sm:p-4 rounded-xl border border-blue-900/30 bg-blue-50/50 dark:bg-blue-950/20 text-slate-900 dark:text-blue-50 space-y-1">`;
  html += `<div class="flex items-start gap-2.5">`;
  html += `<span class="assertion-badge-r inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-black bg-blue-900 text-white shrink-0 tracking-wide">${reasonLabel}</span>`;
  html += `<span class="font-semibold text-sm sm:text-base leading-relaxed">${match[5]?.trim() || ''}</span>`;
  html += `</div></div>`;

  if (codeInstruction) {
    html += `<div class="pt-1.5"><p class="exam-codes-label font-bold text-xs sm:text-sm text-blue-950 dark:text-sky-300">${codeInstruction}</p></div>`;
  }

  html += `</div>`;
  return html;
}

/**
 * The closing question of a statement-based MCQ ("Which of the statements given above is/are correct?",
 * "How many of the above …", "उपर्युक्त में से …", "ऊपर दिए गए कथनों में से …", "कूट :"), which must sit on its
 * own line under the statements and never be glued to the last one.
 */
const CLOSING_QUESTION = String.raw`(?:Which\s+(?:of\s+the|one\s+of\s+the|among\s+the)\s+(?:statements?|above|following|pairs?|options?)|How\s+many\s+of\s+the\s+(?:above|statements|pairs|following)|Select\s+the\s+correct\s+(?:answer|code|option)|Choose\s+the\s+correct\s+(?:answer|code|option)|Codes?\s*[:\-]|उपर्युक्त में से|उपर्युक्त कथनों में से|ऊपर दिए गए(?: कथनों| युग्मों)? में से|ऊपर दिए गए कथनों|इनमें से कौन|सही शब्दों को|नीचे दिए गए कूट|दिए गए कूट|सही उत्तर चुनिए|कूट\s*[:\-])`;
const CLOSING_INLINE = new RegExp(String.raw`([^
])\s+(` + CLOSING_QUESTION + ')', 'gi');
const CLOSING_LINE = new RegExp('^' + CLOSING_QUESTION, 'i');

/**
 * Automatically splits inline statements written on a single line
 * (e.g. "I. ... II. ... III. ...", "1. ... 2. ... 3. ...", or "A. ... B. ... C. ...")
 * so they appear neatly line-by-line (ऊपर-नीचे).
 */
export function normalizeInlineNumberedStatements(input: string): string {
  if (!input || typeof input !== 'string') return '';
  let text = input;

  // 1. Separate Roman numerals: I. II. III. IV. or (I), (II), (III), (IV) or i., ii., iii., iv.
  const hasInlineRoman = /(?:[IVXLCDM]+[\.\)]|\([IVXLCDM]+\))\s+[^\n]+(?:\s+[IVXLCDM]+[\.\)]|\([IVXLCDM]+\))/i.test(text);
  if (hasInlineRoman) {
    text = text.replace(/([:।\?\n]|^)\s*([IVXLCDM]+[\.\)]|\([IVXLCDM]+\))\s+/gi, '$1\n$2 ');
    text = text.replace(/([^\n])\s+([IVXLCDM]+[\.\)]|\([IVXLCDM]+\))\s+/gi, '$1\n$2 ');
  }

  // 2. Arabic digits inline: 1. ... 2. ... 3. ... or (1) ... (2) ...
  const hasInlineDigits = /(?:[1-5][\.\)]|\([1-5]\))\s+[^\n]+(?:\s+[1-5][\.\)]|\([1-5]\))/i.test(text);
  if (hasInlineDigits) {
    text = text.replace(/([:।\?\n]|^)\s*([1-5][\.\)]|\([1-5]\))\s+/g, '$1\n$2 ');
    text = text.replace(/([^\n])\s+([1-5][\.\)]|\([1-5]\))\s+/g, '$1\n$2 ');
  }

  // 3. Letters as statements inside question body: A. B. C. D. when followed by prompt e.g. 'सही शब्दों को विचारानुसार क्रम दीजिए'
  const hasInlineLetters = /(?:[A-D][\.\)]|\([A-D]\))\s+[^\n]+(?:\s+[B-D][\.\)]|\([B-D]\))/i.test(text);
  if (hasInlineLetters) {
    text = text.replace(/([:।\?\n]|^)\s*([A-D][\.\)]|\([A-D]\))\s+/g, '$1\n$2 ');
    text = text.replace(/([^\n])\s+([A-D][\.\)]|\([A-D]\))\s+/g, '$1\n$2 ');
  }

  // Also separate bottom question line like: 'उपर्युक्त में से कितने...', 'सही शब्दों को विचारानुसार क्रम दीजिए', 'कूट :'
  text = text.replace(CLOSING_INLINE, '$1\n$2');

  return text.trim();
}

/**
 * Auto-formats Chronological / Sequence Ordering questions
 * (e.g. 1. हरियाणा  2. हिमाचल प्रदेश ... कूट / Codes : OR I. ... II. ... OR A. ... B. ...)
 * into authentic numbered item rows.
 */
export interface NumberedStatements {
  prompt: string;
  items: { num: string; text: string }[];
  closing: string;
}

/**
 * Splits a statement-based question into its opening line, numbered statements and closing question
 * ("Which of the statements given above …", "कूट :"). Null when the text has fewer than two numbered statements.
 */
export function parseNumberedStatements(input: string): NumberedStatements | null {
  if (!input || typeof input !== 'string') return null;
  const normalized = normalizeInlineNumberedStatements(input);

  // Must have numbered statements 1..5, Roman I..V, or Letters A..D
  const hasNumberedItems = /(?:^|\n)\s*(?:[1-5]|[IVX]+|[A-D])\s*[\.\)]\s+[^\n]+(?:\n\s*(?:[1-5]|[IVX]+|[B-D])\s*[\.\)]\s+[^\n]+)+/i.test(normalized);
  if (!hasNumberedItems) return null;

  const lines = normalized.split('\n').map(l => l.trim()).filter(Boolean);
  const promptLines: string[] = [];
  const numberedItems: { num: string; text: string }[] = [];
  let codePrompt = '';
  let collectingItems = false;

  for (const line of lines) {
    const itemMatch = line.match(/^([1-5]|[IVX]+|[A-D])[\.\)\:\-]\s*(.+)$/i);
    // "Which of the following …" before any statement is the question's opening line, not its closing one
    const isCodeLine = CLOSING_LINE.test(line) && (numberedItems.length > 0 || /^(?:कूट|Codes?)\s*[:\-]/i.test(line));

    if (isCodeLine) {
      codePrompt = (codePrompt ? codePrompt + ' ' : '') + line;
      collectingItems = false;
      continue;
    }

    if (itemMatch && !isCodeLine) {
      collectingItems = true;
      numberedItems.push({
        num: itemMatch[1],
        text: itemMatch[2].trim()
      });
      continue;
    }

    if (collectingItems) {
      // Continuation of previous item or new prompt
      if (numberedItems.length > 0 && !isCodeLine) {
        numberedItems[numberedItems.length - 1].text += ' ' + line;
      }
    } else {
      if (numberedItems.length === 0) {
        promptLines.push(line);
      } else {
        codePrompt = (codePrompt ? codePrompt + ' ' : '') + line;
      }
    }
  }

  if (numberedItems.length < 2) return null;
  return { prompt: promptLines.join(' '), items: numberedItems, closing: codePrompt };
}

export function formatStatementOrderingInText(input: string): string {
  if (!input || typeof input !== 'string') return '';
  if (input.includes('statement-ordering-container') || input.includes('assertion-reason-container')) return input;

  // First normalize any single-line inline statements into clean multiline
  const normalized = normalizeInlineNumberedStatements(input);
  const parsed = parseNumberedStatements(input);
  if (!parsed) return normalized;
  const { prompt, items: numberedItems, closing: codePrompt } = parsed;
  const promptLines = prompt ? [prompt] : [];

  let html = `<div class="statement-ordering-container my-3 space-y-3">`;
  if (promptLines.length > 0) {
    html += `<p class="font-bold leading-relaxed mb-2">${promptLines.join(' ')}</p>`;
  }

  html += `<div class="statement-ordering-card p-3 sm:p-4 rounded-xl border border-blue-900/30 bg-blue-50/30 dark:bg-blue-950/20 space-y-2">`;
  for (const item of numberedItems) {
    html += `<div class="flex items-start gap-3 py-1">`;
    html += `<span class="statement-number-badge inline-flex items-center justify-center min-w-[1.6rem] h-6 px-1.5 rounded-md text-xs font-black bg-blue-950 text-white shrink-0">${item.num}</span>`;
    html += `<span class="font-semibold text-sm sm:text-base leading-relaxed text-slate-900 dark:text-blue-50">${item.text}</span>`;
    html += `</div>`;
  }
  html += `</div>`;

  if (codePrompt) {
    html += `<div class="pt-1.5"><p class="exam-codes-label font-bold text-xs sm:text-sm text-blue-950 dark:text-sky-300">${codePrompt}</p></div>`;
  }

  html += `</div>`;
  return html;
}

/**
 * Universal helper that formats question text (Match Lists, Markdown Tables, Assertion-Reason, Statement Ordering)
 * and returns whether HTML rendering (dangerouslySetInnerHTML) is needed.
 */
export function renderFormattedQuestionText(input: string): { isHtml: boolean; formatted: string } {
  if (!input) return { isHtml: false, formatted: '' };

  let formatted = input;
  // Convert Markdown image syntax ![alt](url) to responsive centered HTML <img> tag
  formatted = formatted.replace(
    /!\[(.*?)\]\(((?:https?:\/\/|\/)[^\s\)]+)\)/g,
    '<div class="my-2.5 flex justify-center"><img src="$2" alt="$1" class="max-h-72 max-w-full rounded-xl shadow-xs object-contain" /></div>'
  );
  formatted = formatMatchListsInText(formatted);
  formatted = parseMarkdownTables(formatted);
  formatted = formatAssertionReasonInText(formatted);
  formatted = formatStatementOrderingInText(formatted);

  const isHtml = formatted.includes('<') ||
                 formatted.includes('match-list-container') ||
                 formatted.includes('assertion-reason-container') ||
                 formatted.includes('statement-ordering-container') ||
                 formatted.includes('<table') ||
                 formatted.includes('<div') ||
                 formatted.includes('<p');

  return { isHtml, formatted };
}

/**
 * Sanitizes and repairs questions where List-I / List-II or option codes (a) (b) (c) (d)
 * were jumbled into option fields or left inside questionText during import.
 */
export function sanitizeAndRepairQuestion<T extends Record<string, any>>(q: T | null | undefined, activeLang: 'en' | 'hi' = 'en'): T | null | undefined {
  if (!q) return q;

  // Guard: If question already possesses valid structured options (optionA..optionD) and is not a corrupted legacy record, return as-is
  const hasValidStructuredOptions = !!(q.optionA && q.optionB && q.optionC && q.optionD);
  const isCanonicalOrStructured = q.isCanonical || q.matchingData || q.orderingItems || q.assertionReason || hasValidStructuredOptions;

  if (isCanonicalOrStructured && hasValidStructuredOptions) {
    const rawEn = (q as Record<string, any>).questionText || '';
    const rawHi = (q as Record<string, any>).questionTextHi || '';
    const textEn = activeLang === 'hi' ? (rawHi || rawEn) : (rawEn || rawHi);
    const textHi = rawHi || rawEn;

    let formattedQText = formatMatchListsInText(textEn);
    formattedQText = parseMarkdownTables(formattedQText);
    formattedQText = formatAssertionReasonInText(formattedQText);
    formattedQText = formatStatementOrderingInText(formattedQText);

    let formattedQTextHi = formatMatchListsInText(textHi);
    formattedQTextHi = parseMarkdownTables(formattedQTextHi);
    formattedQTextHi = formatAssertionReasonInText(formattedQTextHi);
    formattedQTextHi = formatStatementOrderingInText(formattedQTextHi);

    return {
      ...q,
      questionText: formattedQText,
      questionTextHi: formattedQTextHi
    };
  }

  let rawQText = q.questionText || '';
  let rawQTextHi = q.questionTextHi || '';

  let optA = q.optionA || q.optionAHi || '';
  let optB = q.optionB || q.optionBHi || '';
  let optC = q.optionC || q.optionCHi || '';
  let optD = q.optionD || q.optionDHi || '';
  let optE = q.optionE || q.optionEHi || '';

  // Multi-line or single-line option choices regex (e.g. "(a) 3 4 1 2 (b) 1 2 3 4 (c) 3 1 2 4 (d) 4 3 2 1")
  const multiLineOptionsRegex = /(?:^|\n|\s*)(?:\(([a-dA-D1-4क-घ])\)|([a-dA-D1-4क-घ])[\)\.\:\t]+)\s*([\s\S]+?)\s*(?:\(([b-eB-E2-5ख-ङ])\)|([b-eB-E2-5ख-ङ])[\)\.\:\t]+)\s*([\s\S]+?)\s*(?:\(([cC3ग])\)|([cC3ग])[\)\.\:\t]+)\s*([\s\S]+?)\s*(?:\(([dD4घ])\)|([dD4घ])[\)\.\:\t]+)\s*([\s\S]+?)(?=\s*(?:\([eE5ङ]\)|[eE5ङ][\)\.\:\t]+|Ans|Answer|Explanation|Sol|Solution|$))/i;

  let extractedOptA = '';
  let extractedOptB = '';
  let extractedOptC = '';
  let extractedOptD = '';
  let extractedOptE = '';
  let foundEmbeddedOptions = false;

  const tryExtractOptions = (str: string) => {
    if (!str) return false;
    const match = multiLineOptionsRegex.exec(str);
    if (match) {
      foundEmbeddedOptions = true;
      extractedOptA = match[3].trim();
      extractedOptB = match[6].trim();
      extractedOptC = match[9].trim();
      const restD = match[12].trim();

      const optEMatch = /(?:\(([eE5ङ])\)|[eE5ङ][\)\.\:\t]+)\s*([\s\S]+?)$/i.exec(restD);
      if (optEMatch) {
        extractedOptE = optEMatch[2].trim().replace(/\s*(?:Ans|Answer|Explanation|Sol|Solution).*$/i, '');
        extractedOptD = restD.substring(0, optEMatch.index).trim();
      } else {
        extractedOptD = restD.replace(/\s*(?:Ans|Answer|Explanation|Sol|Solution).*$/i, '');
      }
      return true;
    }
    return false;
  };

  // Search across option fields (especially optD, optC) and questionText for embedded choices
  if (
    !tryExtractOptions(optD) &&
    !tryExtractOptions(optC) &&
    !tryExtractOptions(optB) &&
    !tryExtractOptions(optA) &&
    !tryExtractOptions(rawQText)
  ) {
    tryExtractOptions(rawQTextHi);
  }

  // Check if option fields contain stolen table rows (pipes '|' or list items)
  const isStolenOptionsTable = (optA.includes('|') || optB.includes('|') || optC.includes('|') || optD.includes('|')) ||
                               (foundEmbeddedOptions && (!optA || !optB || !optC || !optD));

  if (isStolenOptionsTable) {
    const tableFragments: string[] = [];

    [optA, optB, optC, optD, optE].forEach((optStr) => {
      if (!optStr) return;
      // Strip out the embedded option choices block if present
      let cleanFrag = optStr.replace(multiLineOptionsRegex, '').trim();
      cleanFrag = cleanFrag.replace(/^[a-dA-D][\)\.\:]\s*/, '');
      if (cleanFrag) {
        tableFragments.push(cleanFrag);
      }
    });

    if (foundEmbeddedOptions) {
      optA = extractedOptA;
      optB = extractedOptB;
      optC = extractedOptC;
      optD = extractedOptD;
      if (extractedOptE) optE = extractedOptE;

      rawQText = rawQText.replace(multiLineOptionsRegex, '').trim();
      rawQTextHi = rawQTextHi.replace(multiLineOptionsRegex, '').trim();
    }

    if (tableFragments.length > 0) {
      const mergedTableRows = '\n' + tableFragments.join('\n');
      if (rawQText && !rawQText.includes(tableFragments[0])) {
        rawQText += mergedTableRows;
      }
      if (rawQTextHi && !rawQTextHi.includes(tableFragments[0])) {
        rawQTextHi += mergedTableRows;
      }
    }
  }

  // Format standard Match List tables, Assertion-Reason, and Statement Ordering if rawQText / rawQTextHi contains matching patterns
  let formattedQText = formatMatchListsInText(rawQText);
  formattedQText = parseMarkdownTables(formattedQText);
  formattedQText = formatAssertionReasonInText(formattedQText);
  formattedQText = formatStatementOrderingInText(formattedQText);

  let formattedQTextHi = rawQTextHi ? formatMatchListsInText(rawQTextHi) : formattedQText;
  formattedQTextHi = parseMarkdownTables(formattedQTextHi);
  formattedQTextHi = formatAssertionReasonInText(formattedQTextHi);
  formattedQTextHi = formatStatementOrderingInText(formattedQTextHi);

  return {
    ...q,
    questionText: formattedQText,
    questionTextHi: formattedQTextHi,
    optionA: optA,
    optionB: optB,
    optionC: optC,
    optionD: optD,
    optionE: optE,
    optionAHi: q.optionAHi || optA,
    optionBHi: q.optionBHi || optB,
    optionCHi: q.optionCHi || optC,
    optionDHi: q.optionDHi || optD,
    optionEHi: q.optionEHi || optE,
  };
}
