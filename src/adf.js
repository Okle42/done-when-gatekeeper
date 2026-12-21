// Atlassian Document Format (ADF) helpers: read a description as plain lines,
// and build the sections the gatekeeper appends.

const BLOCK_TYPES = new Set([
  'paragraph', 'heading', 'listItem', 'taskItem', 'decisionItem',
  'codeBlock', 'blockquote', 'panel', 'rule', 'tableRow', 'expand',
]);

/** Turn an ADF document (or a plain string) into text, one block per line. */
export function adfToText(doc) {
  if (doc == null) return '';
  if (typeof doc === 'string') return doc;
  const lines = [];
  let current = '';

  const flush = () => {
    if (current.trim() !== '') lines.push(current.replace(/\s+$/, ''));
    current = '';
  };

  const walk = (node, depth) => {
    if (!node || typeof node !== 'object') return;
    switch (node.type) {
      case 'text':
        current += node.text || '';
        return;
      case 'hardBreak':
        flush();
        return;
      case 'mention':
        current += node.attrs?.text || '@someone';
        return;
      case 'emoji':
        current += node.attrs?.text || node.attrs?.shortName || '';
        return;
      case 'inlineCard':
        current += node.attrs?.url || '';
        return;
      case 'heading':
        flush();
        current = '#'.repeat(node.attrs?.level || 1) + ' ';
        (node.content || []).forEach((c) => walk(c, depth));
        flush();
        return;
      case 'listItem':
        flush();
        current = '  '.repeat(depth) + '- ';
        (node.content || []).forEach((c) => {
          if (c.type === 'paragraph') {
            (c.content || []).forEach((cc) => walk(cc, depth));
          } else {
            flush();
            walk(c, depth + 1);
          }
        });
        flush();
        return;
      case 'taskItem':
        flush();
        current = '  '.repeat(depth) + (node.attrs?.state === 'DONE' ? '- [x] ' : '- [ ] ');
        (node.content || []).forEach((c) => walk(c, depth));
        flush();
        return;
      default:
        if (BLOCK_TYPES.has(node.type)) flush();
        (node.content || []).forEach((c) => walk(c, depth));
        if (BLOCK_TYPES.has(node.type)) flush();
    }
  };

  walk(doc, 0);
  flush();
  return lines.join('\n');
}

const textNode = (text) => ({ type: 'text', text });

/** A level-3 heading followed by a bullet list. */
export function sectionAdf(title, items) {
  const clean = items.map((s) => String(s).trim()).filter(Boolean);
  if (clean.length === 0) return [];
  return [
    { type: 'heading', attrs: { level: 3 }, content: [textNode(title)] },
    {
      type: 'bulletList',
      content: clean.map((item) => ({
        type: 'listItem',
        content: [{ type: 'paragraph', content: [textNode(item)] }],
      })),
    },
  ];
}

/** Append blocks to an existing ADF document without touching what is there. */
export function appendToAdf(doc, blocks) {
  const base = doc && typeof doc === 'object' && doc.type === 'doc'
    ? doc
    : { type: 'doc', version: 1, content: [] };
  const existing = Array.isArray(base.content) ? base.content : [];
  // Jira rejects an empty paragraph-only doc mixed with new blocks? No — but an
  // empty description arrives as null, so start fresh then.
  return { ...base, version: 1, content: [...existing, ...blocks] };
}
