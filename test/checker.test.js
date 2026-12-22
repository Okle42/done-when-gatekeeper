import test from 'node:test';
import assert from 'node:assert/strict';
import { checkIssue, parseSections, findVagueWords, findLimits } from '../src/checker.js';
import { adfToText, sectionAdf, appendToAdf } from '../src/adf.js';

const GOOD = `## Why
Support agents lose 10 minutes per ticket finding the order, so that is what we fix.

## Done when
- [ ] GET /orders/{id} returns 200 with the order's status and items
- [ ] An unknown id returns 404 with {"error":"not_found"}
- [ ] The order panel shows the status within 2 s of opening the ticket

## Limits
- p95 latency under 300 ms, measured with 50 requests in flight on the largest account (20,000 orders)

## Out of scope
- Editing orders from the panel
- Orders older than 2 years`;

test('a well-written item is ready', () => {
  const r = checkIssue({ summary: 'Show the order in the ticket', description: GOOD, issueType: 'Story' });
  assert.equal(r.verdict, 'ready', JSON.stringify(r.checks, null, 1));
  assert.ok(r.score >= 90, `score ${r.score}`);
  assert.deepEqual(r.missing, []);
  assert.equal(r.sections.doneWhen.length, 3);
});

test('an empty description fails and gets drafts for every section', () => {
  const r = checkIssue({ summary: 'Make export faster', description: '', issueType: 'Task' });
  assert.equal(r.verdict, 'not-ready');
  assert.ok(r.score < 30, `score ${r.score}`);
  assert.ok(r.suggestions.doneWhen.length >= 3);
  assert.ok(r.suggestions.outOfScope.length >= 1);
  // "faster" in the summary asks for a number.
  const limits = r.checks.find((c) => c.id === 'limits');
  assert.equal(limits.status, 'fail');
  assert.ok(r.suggestions.limits[0].includes('faster'));
});

test('vague criteria are flagged with a rewrite hint', () => {
  const r = checkIssue({
    summary: 'Search',
    description: 'Acceptance criteria:\n- Search should be fast\n- Results are user-friendly\n- Returns 20 results per page',
  });
  const c = r.checks.find((x) => x.id === 'checkable');
  assert.equal(c.status, 'fail');
  assert.equal(c.items.length, 2);
  assert.match(c.items[0].hint, /ms/);
  assert.equal(r.verdict === 'ready', false);
});

test('a limit without how it is measured is a warning', () => {
  const r = checkIssue({ summary: 'API', description: 'Done when:\n- the endpoint returns 200\nLimits:\n- under 1 s\nOut of scope:\n- auth' });
  assert.equal(r.checks.find((c) => c.id === 'limits').status, 'warn');
  assert.match(r.suggestions.limits[0], /margin/);
});

test('bug drafts talk about reproduction and a regression test', () => {
  const r = checkIssue({ summary: 'Crash on save', description: 'It crashes when I save.', issueType: 'Bug' });
  assert.match(r.suggestions.doneWhen.join('\n'), /regression test/);
});

test('gherkin counts as done-when', () => {
  const { found, sections } = parseSections('Given a logged-in user\nWhen they open the page\nThen the list shows 10 rows');
  assert.equal(found.doneWhen, true);
  assert.equal(sections.doneWhen.length, 3);
});

test('inline heading keeps its text', () => {
  const { sections } = parseSections('Done when: the CSV has one row per order');
  assert.deepEqual(sections.doneWhen, ['the CSV has one row per order']);
});

test('open questions are found', () => {
  const r = checkIssue({ summary: 'x', description: 'Done when:\n- returns 200\nFormat TBD' });
  assert.equal(r.checks.find((c) => c.id === 'open').status, 'warn');
});

test('vague word matching is whole-word', () => {
  assert.deepEqual(findVagueWords('breakfast is served'), []);
  assert.deepEqual(findVagueWords('it should work'), ['should work']);
  assert.deepEqual(findLimits('under 300 ms and 2 GB'), ['under 300 ms', '2 GB']);
});

test('ADF round trip: read lists and headings, append sections', () => {
  const doc = {
    type: 'doc', version: 1, content: [
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Done when' }] },
      { type: 'bulletList', content: [
        { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'returns 200' }] }] },
      ] },
      { type: 'taskList', content: [{ type: 'taskItem', attrs: { state: 'TODO' }, content: [{ type: 'text', text: 'shows the list' }] }] },
    ],
  };
  const text = adfToText(doc);
  assert.equal(text, '## Done when\n- returns 200\n- [ ] shows the list');
  assert.deepEqual(parseSections(text).sections.doneWhen, ['returns 200', 'shows the list']);
  const appended = appendToAdf(doc, sectionAdf('Out of scope', ['auth', '']));
  assert.equal(appended.content.length, 5);
  assert.equal(adfToText(appended).split('\n').pop(), '- auth');
  assert.equal(appendToAdf(null, sectionAdf('Why', ['x'])).content.length, 2);
});

test('our own drafts never trip the vague-word check', () => {
  for (const issueType of ['Story', 'Bug']) {
    const r = checkIssue({ summary: 'Add a report', issueType, description: '' });
    for (const key of ['doneWhen', 'outOfScope', 'why']) {
      for (const line of r.suggestions[key] || []) {
        const hits = findVagueWords(line).filter((h) => !/report/i.test(h.word || h));
        assert.equal(hits.length, 0, `${issueType}/${key}: ${line} -> ${JSON.stringify(hits)}`);
      }
    }
  }
});

test('drafts appended with blanks still empty are not ready', () => {
  const r = checkIssue({
    summary: 'Make the export faster',
    description: [
      'Users complain the CSV export is slow.',
      '### Why', '- This serves ___ (goal or user), who today ___.',
      '### Done when', '- Given ___, when ___, then ___ (the visible result).',
      '- The check is written down: the command, page or test that shows it, and what it shows.',
      '### Limits', '- Export of the largest account (20,000 rows) finishes in under 4 s, measured 5 runs in a row',
      '### Out of scope', '- Changes outside ___ (component or folder).',
    ].join('\n'),
  });
  assert.notEqual(r.verdict, 'ready');
  assert.ok(r.score < 80);
  assert.ok(r.checks.some((c) => c.id === 'blanks' && c.status === 'fail'));
});

test('a failed check keeps an issue below ready even when the score is high', () => {
  const r = checkIssue({
    summary: 'Order panel',
    description: '### Why\nAgents lose 10 minutes per ticket.\n### Done when\n- GET /orders/1 returns 200 with the status\n- An unknown id returns 404\n### Limits\n- p95 under 300 ms measured with 50 requests in flight',
  });
  assert.equal(r.checks.find((c) => c.id === 'outOfScope').status, 'fail');
  assert.notEqual(r.verdict, 'ready');
});

test('a criterion with a number is not vague just because it says "handles"', () => {
  const r = checkIssue({
    summary: 'Export',
    description: '### Why\nSupport loses time.\n### Done when\n- Export handles 10,000 rows in under 5 s, measured on the largest account\n- An unknown id returns 404\n### Limits\n- under 5 s measured on the largest account\n### Out of scope\n- PDF export',
  });
  assert.equal(r.checks.find((c) => c.id === 'checkable').status, 'pass');
  assert.equal(r.verdict, 'ready');
});

test('Chinese headings are recognised', () => {
  const r = checkIssue({
    summary: '匯出',
    description: '## 目的\n客服每張單花 10 分鐘找訂單。\n## 驗收條件\n- GET /orders/1 回傳 200 與狀態\n- 不存在的 id 回傳 404\n## 限制\n- p95 under 300 ms measured with 50 requests in flight\n## 不做\n- 編輯訂單',
  });
  assert.equal(r.checks.find((c) => c.id === 'doneWhen').status, 'pass');
  assert.equal(r.checks.find((c) => c.id === 'outOfScope').status, 'pass');
  assert.equal(r.checks.find((c) => c.id === 'why').status, 'pass');
});

test('linked context: Why inherited from the parent, blockers and comment questions are reported', () => {
  const r = checkIssue({
    summary: 'Order panel',
    description: '### Done when\n- GET /orders/1 returns 200 with the status\n### Limits\n- p95 under 300 ms measured with 50 requests in flight\n### Out of scope\n- Editing orders',
    context: {
      parent: { key: 'DEMO-10', summary: 'Faster support', why: ['Support agents spend 10 minutes per ticket finding the order.'] },
      links: [{ key: 'DEMO-11', summary: 'Orders API', status: 'In Progress', done: false, blocksThis: true }],
      subtasks: [],
      comments: [{ author: 'Ana', text: 'Which statuses do we show? TBD' }],
      specLinks: [{ title: 'Order panel spec', url: 'https://example.com/spec' }],
    },
  });
  assert.equal(r.checks.find((c) => c.id === 'why').status, 'pass');
  assert.match(r.checks.find((c) => c.id === 'why').detail, /DEMO-10/);
  assert.equal(r.checks.find((c) => c.id === 'blockers').status, 'warn');
  assert.equal(r.checks.find((c) => c.id === 'open').status, 'warn');
  assert.match(r.checks.find((c) => c.id === 'context').detail, /parent DEMO-10/);
  assert.ok(!r.missing.includes('why'));
  assert.notEqual(r.verdict, 'ready', 'an open blocker keeps it from ready');
});

test('without context the scores of the demo issues do not change', () => {
  const r = checkIssue({ summary: 'Make the export faster', description: 'Users complain the CSV export is slow. Make it faster and make sure it works properly with big accounts, etc.' });
  assert.equal(r.score, 10);
  assert.ok(!r.checks.some((c) => c.id === 'context'));
});
