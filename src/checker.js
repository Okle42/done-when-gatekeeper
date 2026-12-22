// The gatekeeper's rules. Pure functions: no Forge imports, so they run in
// tests and in every module (issue panel, Rovo actions, trigger) the same way.
//
// The rules come from running a team of AI coding agents on a four-stage job:
// work items that said exactly how "done" would be checked, stated limits with
// a measured margin, and named what was out of scope were accepted first time;
// the rest came back.

export const SECTION_KEYS = ['why', 'doneWhen', 'limits', 'outOfScope'];

export const SECTION_TITLES = {
  why: 'Why',
  doneWhen: 'Done when',
  limits: 'Limits',
  outOfScope: 'Out of scope',
};

const HEADING_PATTERNS = {
  why: /^(why|goal|goals|problem|background|context|motivation|purpose|為什麼|目的|背景)(?![a-z])/i,
  doneWhen: /^(done when|done-when|acceptance criteria|acceptance|ac|definition of done|dod|success criteria|驗收條件|完成條件|驗收)(?![a-z])/i,
  limits: /^(limits?|constraints?|non-functional( requirements)?|nfrs?|performance|budgets?|上限|限制)(?![a-z])/i,
  outOfScope: /^(out of scope|out-of-scope|not in scope|non-goals?|won'?t do|not included|exclusions?|不做|範圍外)(?![a-z])/i,
};

// Words that sound like a requirement but cannot be checked as written.
export const VAGUE_WORDS = [
  'fast', 'faster', 'quick', 'quickly', 'slow', 'responsive', 'performant', 'efficient',
  'scalable', 'robust', 'reliable', 'stable', 'secure', 'user-friendly', 'user friendly',
  'intuitive', 'simple', 'easy', 'easily', 'clean', 'nice', 'good', 'better', 'best',
  'properly', 'correctly', 'appropriate', 'appropriately', 'as needed', 'as appropriate',
  'etc', 'and so on', 'seamless', 'seamlessly', 'lightweight', 'real-time', 'realtime',
  'optimized', 'optimised', 'minimal', 'reasonable', 'acceptable', 'works', 'working',
  'should work', 'handle', 'handles', 'support', 'supports', 'improve', 'improved',
];

// Hints for rewriting a vague word into something a checker can run.
const REWRITES = {
  fast: 'responds in under ___ ms at the p95, measured with ___ requests in flight',
  faster: 'takes under ___ % of today\'s ___ ms, measured on the same input',
  quick: 'completes in under ___ s for the largest allowed input',
  quickly: 'completes in under ___ s for the largest allowed input',
  slow: 'name the slowest acceptable time: under ___ s',
  responsive: 'first response in under ___ ms; layout checked at ___ px and ___ px widths',
  performant: 'handles ___ requests per second with p95 under ___ ms',
  efficient: 'uses under ___ MB of memory at the largest allowed input',
  scalable: 'stays under ___ ms p95 at ___ × today\'s load',
  robust: 'name the failure it survives: e.g. a restart mid-request loses no accepted write',
  reliable: 'passes ___ runs in a row; name the failure that must not happen',
  stable: 'passes ___ runs in a row with no flaky test',
  secure: 'name the attack it must refuse, and the test that tries it',
  'user-friendly': 'a first-time user finishes ___ in under ___ clicks without help',
  'user friendly': 'a first-time user finishes ___ in under ___ clicks without help',
  intuitive: 'a first-time user finishes ___ without reading docs',
  simple: 'name what "simple" rules out',
  easy: 'name who does it, in how many steps',
  easily: 'name who does it, in how many steps',
  properly: 'say what the correct output is for a named input',
  correctly: 'say what the correct output is for a named input',
  works: 'say which command or screen shows it working, and what it shows',
  working: 'say which command or screen shows it working, and what it shows',
  'should work': 'say which command or screen shows it working, and what it shows',
  handle: 'say what happens for the named input: the response, the message, the state after',
  handles: 'say what happens for the named input: the response, the message, the state after',
  support: 'list the cases supported, and one case that is refused',
  supports: 'list the cases supported, and one case that is refused',
  improve: 'name the number, its value today, and the target',
  improved: 'name the number, its value today, and the target',
  'real-time': 'visible within ___ s of the change',
  realtime: 'visible within ___ s of the change',
  etc: 'list every case; "etc." leaves the checker guessing',
  'and so on': 'list every case; "and so on" leaves the checker guessing',
  'as needed': 'say when it is needed',
  'as appropriate': 'say when it is appropriate',
};

const UNIT = String.raw`(ms|milliseconds?|s|sec|secs|seconds?|min|mins|minutes?|h|hrs?|hours?|days?|kb|mb|gb|tb|kib|mib|gib|%|percent|px|rps|qps|req\/s|requests?|users?|rows?|items?|records?|files?|concurrent|calls?|retries|times|x|×|tokens?|chars?|characters?|lines?|clicks?|steps?)`;
const NUMBER_WITH_UNIT = new RegExp(String.raw`(?:<=|>=|<|>|≤|≥|under|below|over|above|within|at most|at least|less than|more than|no more than|up to|max(?:imum)?|min(?:imum)?)?\s*\d[\d,.]*\s*${UNIT}\b`, 'gi');
const LIMIT_WORDS = /\b(under|below|within|at most|no more than|less than|max(imum)?|limit|budget|timeout|p9[59]|p50|latency|memory|throughput|concurren\w*|size|load)\b/i;
const MEASURE_WORDS = /\b(measured|measure|benchmark\w*|p9[59]|p50|percentile|at \d[\d,.]*\s*\w+|with \d[\d,.]*\s*\w+ in flight|under load|largest|worst case|margin|headroom|on (a|the) (clean|quiet|fresh)|load test|soak|repeat\w*|runs? in a row)\b/i;
const CHECKABLE_HINTS = /(\d|`[^`]+`|"[^"]+"|“[^”]+”|\b(returns?|responds?|shows?|displays?|lists?|creates?|deletes?|updates?|rejects?|refuses?|fails? with|errors? with|passes|logs?|sends?|emails?|saves?|stores?|exports?|imports?|redirects?|status|http|exit code|equals?|matches|contains?|appears?|visible|hidden|disabled|enabled|is (set|shown|empty)|count|given|when|then)\b)/i;
const OPEN_QUESTION = /(\bTBD\b|\bTBC\b|\bTODO\b|\?\?|\bto be decided\b|\bnot sure\b|\bmaybe\b|\band\/or\b|待定|未定)/i;

function normalizeHeading(line) {
  return line
    .replace(/^#+\s*/, '')
    .replace(/^\*\*(.*)\*\*$/, '$1')
    .replace(/^[-*]\s+/, '')
    .replace(/[:：]\s*$/, '')
    .trim();
}

function headingKey(line) {
  const trimmed = line.trim();
  const isHeading = /^#+\s/.test(trimmed) || /^\*\*.*\*\*:?$/.test(trimmed) || /[:：]\s*$/.test(trimmed) ||
    /^[^-*\d].{0,40}[:：]\s*\S/.test(trimmed);
  if (!isHeading) return null;
  const text = normalizeHeading(trimmed.split(/[:：]/)[0]);
  for (const key of SECTION_KEYS) {
    if (HEADING_PATTERNS[key].test(text)) return key;
  }
  return null;
}

/** Split description text into the four sections plus everything else. */
export function parseSections(text) {
  const sections = { why: [], doneWhen: [], limits: [], outOfScope: [], other: [] };
  const found = { why: false, doneWhen: false, limits: false, outOfScope: false };
  let current = 'other';
  for (const raw of String(text || '').split('\n')) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) continue;
    const key = headingKey(line);
    if (key) {
      current = key;
      found[key] = true;
      // "Done when: the export finishes" — keep what follows the colon.
      const rest = line.trim().replace(/^#+\s*/, '').split(/[:：]/).slice(1).join(':').trim();
      if (rest) sections[key].push(rest);
      continue;
    }
    if (/^#+\s/.test(line.trim())) {
      current = 'other';
      sections.other.push(line.trim());
      continue;
    }
    sections[current].push(line.trim().replace(/^([-*]|\d+[.)])\s+(\[[ xX]\]\s+)?/, ''));
  }
  // Gherkin anywhere counts as acceptance criteria.
  if (!found.doneWhen) {
    const gherkin = sections.other.filter((l) => /^(given|when|then|and)\b/i.test(l));
    if (gherkin.some((l) => /^then\b/i.test(l))) {
      sections.doneWhen.push(...gherkin);
      sections.other = sections.other.filter((l) => !gherkin.includes(l));
      found.doneWhen = true;
    }
  }
  return { sections, found };
}

export function findVagueWords(line) {
  const hits = [];
  const lower = ` ${line.toLowerCase()} `;
  for (const word of VAGUE_WORDS) {
    const re = new RegExp(String.raw`(^|[^a-z-])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z-]|$)`, 'i');
    if (re.test(lower)) hits.push(word);
  }
  // Prefer the longer phrase when both match ("should work" over "work").
  return hits.filter((w) => !hits.some((o) => o !== w && o.includes(w)));
}

export function findLimits(text) {
  return Array.from(String(text || '').matchAll(NUMBER_WITH_UNIT), (m) => m[0].trim())
    .filter((m) => /\d/.test(m));
}

// Words that are only vague when nothing measurable follows: "handles 10,000 rows in under 5 s" is checkable.
const SOFT_WORDS = new Set(['handle', 'handles', 'support', 'supports', 'works', 'working', 'should work']);
const MEASURABLE = new RegExp(String.raw`(\d[\d,.]*\s*${UNIT}\b|\b[1-5]\d\d\b)`, 'i');

function criterionCheck(item) {
  let vague = findVagueWords(item);
  if (MEASURABLE.test(item)) vague = vague.filter((w) => !SOFT_WORDS.has(w));
  const observable = CHECKABLE_HINTS.test(item);
  return { text: item, vague, checkable: observable && vague.length === 0 };
}

/**
 * Check one work item.
 * @param {{summary?: string, description?: string, issueType?: string}} issue
 */
export function checkIssue(issue) {
  const summary = String(issue.summary || '').trim();
  const description = String(issue.description || '');
  const issueType = String(issue.issueType || 'Task');
  const context = issue.context || null;
  const parentWhy = (context?.parent?.why || []).filter(Boolean);
  const { sections, found } = parseSections(description);
  const allText = `${summary}\n${description}`;
  const checks = [];

  const add = (id, label, status, detail, extra = {}) =>
    checks.push({ id, label, status, detail, ...extra });

  // 1. Done when present.
  const criteria = sections.doneWhen.map(criterionCheck);
  if (!description.trim()) {
    add('doneWhen', 'Done when', 'fail', 'The description is empty: nobody can tell when this is finished.');
  } else if (criteria.length === 0) {
    add('doneWhen', 'Done when', 'fail', 'No "Done when" / acceptance criteria section. Add the exact checks that will decide whether this is done.');
  } else {
    add('doneWhen', 'Done when', 'pass', `${criteria.length} criteria found.`);
  }

  // 2. Each criterion checkable.
  if (criteria.length > 0) {
    const vagueOnes = criteria.filter((c) => !c.checkable);
    const ratio = (criteria.length - vagueOnes.length) / criteria.length;
    if (vagueOnes.length === 0) {
      add('checkable', 'Criteria are checkable', 'pass', 'Every criterion names an observable result.');
    } else {
      add('checkable', 'Criteria are checkable', ratio >= 0.5 ? 'warn' : 'fail',
        `${vagueOnes.length} of ${criteria.length} criteria cannot be checked as written.`,
        {
          items: vagueOnes.map((c) => ({
            text: c.text,
            vague: c.vague,
            hint: c.vague.length
              ? c.vague.map((w) => `"${w}" → ${REWRITES[w] || 'replace with an observable result'}`).join('; ')
              : 'Say what a person or a test would see: an output, a status, a number.',
          })),
        });
    }
  }

  // 3. Limits are numbers, measured at a stated size.
  const limitNumbers = findLimits(allText);
  const vagueQuality = findVagueWords(allText).filter((w) =>
    ['fast', 'faster', 'quick', 'quickly', 'slow', 'responsive', 'performant', 'efficient', 'scalable',
      'real-time', 'realtime', 'lightweight', 'optimized', 'optimised'].includes(w));
  const mentionsLimit = limitNumbers.length > 0 || LIMIT_WORDS.test(allText) || vagueQuality.length > 0 || found.limits;
  if (!mentionsLimit) {
    add('limits', 'Limits measured', 'info', 'No time, size or load limit is mentioned. If one applies, state it as a number.');
  } else if (vagueQuality.length > 0 && limitNumbers.length === 0) {
    add('limits', 'Limits measured', 'fail',
      `Speed or size is asked for ("${vagueQuality.join('", "')}") without a number.`,
      { items: vagueQuality.map((w) => ({ text: w, vague: [w], hint: REWRITES[w] || 'state it as a number' })) });
  } else if (limitNumbers.length > 0 && !MEASURE_WORDS.test(allText)) {
    add('limits', 'Limits measured', 'warn',
      `Limits found (${limitNumbers.slice(0, 4).join(', ')}) but not how they are measured. Say at what size or load, and ask for a margin below the limit, not just "within" it.`,
      { limits: limitNumbers });
  } else {
    add('limits', 'Limits measured', 'pass', `Limits stated with how they are measured (${limitNumbers.slice(0, 4).join(', ') || 'see Limits'}).`, { limits: limitNumbers });
  }

  // 4. Out of scope.
  if (sections.outOfScope.length > 0) {
    add('outOfScope', 'Out of scope', 'pass', `${sections.outOfScope.length} exclusions listed.`);
  } else {
    add('outOfScope', 'Out of scope', 'fail', 'Nothing is ruled out. Name what not to touch, so the work does not grow while it is built.');
  }

  // 5. Why.
  const soThat = /\bso that\b|\bin order to\b|\bbecause\b/i.test(allText);
  const inheritsWhy = sections.why.length === 0 && !soThat && parentWhy.length > 0;
  if (sections.why.length > 0 || soThat) {
    add('why', 'Why', 'pass', 'The reason for the work is stated.');
  } else if (inheritsWhy) {
    add('why', 'Why', 'pass', `Inherited from the parent ${context.parent.key}: "${parentWhy[0].slice(0, 160)}"`);
  } else {
    add('why', 'Why', 'warn', 'No reason given. One line on which goal this serves lets the builder make the small calls right.');
  }

  // 6. Open questions.
  const open = description.split('\n').filter((l) => OPEN_QUESTION.test(l)).map((l) => l.trim());
  // Questions left open in the comments count too: the ticket is not settled until they are ruled.
  for (const c of context?.comments || []) {
    for (const l of String(c.text || '').split('\n')) {
      if (OPEN_QUESTION.test(l)) open.push(`In a comment by ${c.author || 'someone'}: ${l.trim()}`);
    }
  }
  if (open.length > 0) {
    add('open', 'No open questions', 'warn',
      `${open.length} open question(s). Rule each one, write the ruling down, and keep going.`,
      { items: open.slice(0, 5).map((t) => ({ text: t, vague: [], hint: 'Decide it and write the decision here.' })) });
  } else {
    add('open', 'No open questions', 'pass', 'Nothing left as TBD.');
  }

  // 7. Size.
  if (criteria.length > 8) {
    add('size', 'One item, one job', 'warn', `${criteria.length} criteria: consider splitting into smaller items that can each be accepted on their own.`);
  } else {
    add('size', 'One item, one job', 'pass', 'Small enough to accept in one review.');
  }

  // 8. Linked work that blocks this item (from issue links), and what context was read.
  if (context) {
    const blockers = (context.links || []).filter((l) => l.blocksThis && !l.done);
    if (blockers.length > 0) {
      add('blockers', 'Not blocked', 'warn',
        `${blockers.length} linked item(s) block this one and are not done. Start after them, or agree what can start now.`,
        { items: blockers.slice(0, 5).map((b) => ({ text: `${b.key} ${b.summary}`, vague: [], hint: `${b.status || 'open'}` })) });
    }
    const read = [];
    if (context.parent) read.push(`parent ${context.parent.key}`);
    if ((context.links || []).length) read.push(`${context.links.length} linked issue(s)`);
    if ((context.subtasks || []).length) read.push(`${context.subtasks.length} subtask(s)`);
    if ((context.comments || []).length) read.push(`${context.comments.length} comment(s)`);
    if ((context.specLinks || []).length) read.push(`${context.specLinks.length} linked page(s): ${context.specLinks.slice(0, 2).map((l) => l.title).join(', ')}`);
    add('context', 'Context read', 'info', read.length ? `Also read: ${read.join('; ')}.` : 'No parent, links, subtasks or comments to read.');
  }

  // 9. Blanks left from a draft.
  const blanks = (description.match(/_{2,}/g) || []).length;
  if (blanks > 0) {
    add('blanks', 'Blanks filled in', 'fail',
      `${blanks} blank(s) (___) are still empty. Fill each one with a real value, or ask the agent to propose them.`);
  }

  // Ready means it can start now: a failed check, an empty blank or an open blocker keeps it below 80.
  const blocked = checks.some((c) => c.status === 'fail' || c.id === 'blockers');
  let score = scoreChecks(checks);
  if (blocked) score = Math.min(score, 79);
  const verdict = score >= 80 ? 'ready' : score >= 50 ? 'needs-work' : 'not-ready';
  return {
    summary,
    issueType,
    score,
    verdict,
    checks,
    sections,
    missing: SECTION_KEYS.filter((k) => !found[k] && sections[k].length === 0 &&
      !(k === 'why' && (soThat || inheritsWhy)) && !(k === 'limits' && !mentionsLimit)),
    suggestions: withContext(suggest({ summary, issueType, sections, checks, vagueQuality, limitNumbers }), context, parentWhy),
  };
}

// Drafts that use what the linked work already says, instead of a blank.
function withContext(sugg, context, parentWhy) {
  if (!context) return sugg;
  const out = { ...sugg };
  if (parentWhy.length > 0) out.why = []; // inherited, nothing to draft
  const done = (context.links || []).filter((l) => l.blocksThis && !l.done);
  if (done.length > 0 && (out.doneWhen || []).length > 0) {
    out.doneWhen = [...out.doneWhen, `Checked after ${done.map((b) => b.key).join(', ')} ${done.length > 1 ? 'are' : 'is'} done, since this item builds on ${done.length > 1 ? 'them' : 'it'}.`];
  }
  return out;
}

const WEIGHTS = { doneWhen: 35, checkable: 20, limits: 15, outOfScope: 15, why: 10, open: 3, size: 2 };
const STATUS_FACTOR = { pass: 1, info: 1, warn: 0.5, fail: 0 };

export function scoreChecks(checks) {
  let total = 0;
  let got = 0;
  for (const c of checks) {
    const w = WEIGHTS[c.id] || 0;
    total += w;
    got += w * (STATUS_FACTOR[c.status] ?? 0);
  }
  // "checkable" is only judged when criteria exist; without them it scores 0.
  if (!checks.some((c) => c.id === 'checkable')) total += WEIGHTS.checkable;
  return total ? Math.round((got / total) * 100) : 0;
}

/** Draft text for the sections that are missing. Blanks (___) are for a person to fill. */
export function suggest({ summary, issueType, sections, checks, vagueQuality, limitNumbers }) {
  const subject = summary || 'this change';
  const type = issueType.toLowerCase();
  const out = { why: [], doneWhen: [], limits: [], outOfScope: [] };

  if (sections.why.length === 0) {
    out.why.push(`This serves ___ (goal or user), who today ___. "${subject}" changes that by ___.`);
  }

  if (sections.doneWhen.length === 0) {
    if (type.includes('bug')) {
      out.doneWhen.push('The reproduction steps in this issue no longer reproduce the problem on ___ (environment).');
      out.doneWhen.push('A regression test that fails before the fix and passes after it is committed.');
      out.doneWhen.push('Nothing else changes: the full test suite passes from a fresh checkout.');
    } else {
      out.doneWhen.push(`Given ___, when ___, then ___ (the visible result of "${subject}").`);
      out.doneWhen.push('The check is written down: the command, page or test that shows it, and what it shows.');
      out.doneWhen.push('It holds for an empty input and for the largest allowed input (___).');
      out.doneWhen.push('Someone other than the builder runs the check from a fresh checkout and gets the same result.');
    }
  } else {
    const checkable = checks.find((c) => c.id === 'checkable');
    for (const item of checkable?.items || []) {
      out.doneWhen.push(`Rewrite "${item.text}": ${item.hint}`);
    }
  }

  if (vagueQuality.length > 0 && limitNumbers.length === 0) {
    for (const w of vagueQuality) out.limits.push(`"${w}" → ${REWRITES[w]}`);
  } else if (limitNumbers.length > 0 && checks.find((c) => c.id === 'limits')?.status === 'warn') {
    out.limits.push(`Measure ${limitNumbers[0]} at the largest allowed size (___), with ___ in flight; accept only with a margin (e.g. 80% of the limit).`);
  }

  if (sections.outOfScope.length === 0) {
    out.outOfScope.push('Changes outside ___ (component or folder).');
    out.outOfScope.push('Refactoring or restyling code that this item does not need.');
    out.outOfScope.push('___ (the nearest related request that comes next, not now).');
  }
  return out;
}
