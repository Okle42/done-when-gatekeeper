// Unit tests for the Rovo action handlers, with Jira faked out.
// Run with: node --test --experimental-test-module-mocks test/
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

const doc = (...lines) => ({ type: 'doc', version: 1, content: lines.map((t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] })) });
const issues = {
  'DEMO-1': { key: 'DEMO-1', fields: { summary: 'Make the export faster', description: doc('Users complain the CSV export is slow. Make it faster and make sure it works properly, etc.'), issuetype: { name: 'Story' }, labels: [], status: { name: 'To Do' }, issuelinks: [], subtasks: [], comment: { comments: [] } } },
};
const calls = [];
const respond = (body, status = 200) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });

function requestJira(path, init = {}) {
  const url = String(path);
  calls.push({ url, method: init.method || 'GET', body: init.body });
  if (url.includes('/remotelink')) return respond([]);
  if (url.includes('/properties/')) return respond(null, 204);
  if (url.startsWith('/rest/api/3/search/jql')) return respond({ issues: Object.values(issues) });
  const m = url.match(/^\/rest\/api\/3\/issue\/([A-Z]+-\d+)/);
  if (m && (init.method || 'GET') === 'PUT') {
    const body = JSON.parse(init.body);
    if (body.fields?.description) issues[m[1]].fields.description = body.fields.description;
    return respond(null, 204);
  }
  if (m) return issues[m[1]] ? respond(issues[m[1]]) : respond({ errorMessages: ['not found'] }, 404);
  return respond({}, 404);
}

mock.module('@forge/api', {
  defaultExport: { asUser: () => ({ requestJira }), asApp: () => ({ requestJira }) },
  namedExports: { route: (strings, ...vals) => strings.reduce((a, s, i) => a + s + (i < vals.length ? encodeURIComponent(vals[i]) : ''), '') },
});
mock.module('@forge/resolver', { defaultExport: class { define() {} getDefinitions() { return {}; } } });

const { checkIssueAction, addSectionsAction, scanProjectAction } = await import('../src/index.js');

test('check-issue returns the score, problems, drafts and the linked context', async () => {
  const out = await checkIssueAction({ issueKey: 'DEMO-1' });
  assert.equal(out.issueKey, 'DEMO-1');
  assert.equal(out.score, 10);
  assert.equal(out.verdict, 'not-ready');
  assert.ok(out.missingSections.includes('Done when'));
  assert.ok(out.draftsWithBlanks.doneWhen.length > 0);
  assert.deepEqual(out.linkedContext.links, []);
});

test('check-issue takes the issue from the Rovo context when no key is given', async () => {
  const out = await checkIssueAction({ context: { jira: { issueKey: 'demo-1' } } });
  assert.equal(out.issueKey, 'DEMO-1');
});

test('check-issue reports a bad key instead of throwing', async () => {
  const out = await checkIssueAction({ issueKey: 'not a key' });
  assert.match(out.error, /not an issue key/);
});

test('add-sections appends the sections and returns the new score', async () => {
  const out = await addSectionsAction({
    issueKey: 'DEMO-1',
    why: 'Support loses 10 minutes per ticket.',
    doneWhen: '- The export of 20,000 rows finishes in under 4 s, measured 5 runs in a row\n- An empty account exports a header-only file',
    limits: 'Under 4 s for 20,000 rows, measured 5 runs in a row',
    outOfScope: 'PDF export',
  });
  assert.deepEqual(out.added, ['Why (1)', 'Done when (2)', 'Limits (1)', 'Out of scope (1)']);
  assert.ok(out.newScore > 10);
  const put = calls.find((c) => c.method === 'PUT' && c.url === '/rest/api/3/issue/DEMO-1');
  assert.ok(put, 'the description was written');
  assert.match(put.body, /Users complain the CSV export is slow/, 'the original text is kept');
});

test('scan-project lists open issues worst first', async () => {
  const out = await scanProjectAction({ projectKey: 'demo' });
  assert.equal(out.projectKey, 'DEMO');
  assert.equal(out.checked, 1);
  assert.ok(Array.isArray(out.worstFirst));
});

test('scan-project refuses a bad project key', async () => {
  const out = await scanProjectAction({ projectKey: 'no spaces allowed' });
  assert.match(out.error, /project key/);
});
