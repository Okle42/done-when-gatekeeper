import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { checkIssue, SECTION_TITLES, SECTION_KEYS } from './checker.js';
import { adfToText, appendToAdf, sectionAdf } from './adf.js';

const LABEL = 'needs-done-when';
const PROPERTY = 'done-when-gatekeeper';
const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;

// ---------- Jira access ----------

function jira(asApp) {
  return asApp ? api.asApp() : api.asUser();
}

async function readJson(res, what) {
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const err = new Error(`${what} failed: ${res.status} ${body.slice(0, 300)}`);
    err.status = res.status;
    throw err;
  }
  if (res.status === 204) return null;
  return res.json();
}

async function getIssue(issueKey, { asApp = false } = {}) {
  if (!ISSUE_KEY.test(String(issueKey || ''))) {
    throw new Error(`"${issueKey}" is not an issue key like ABC-123.`);
  }
  const res = await jira(asApp).requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=summary,description,issuetype,labels,status`,
    { headers: { Accept: 'application/json' } },
  );
  const data = await readJson(res, `Reading ${issueKey}`);
  return {
    key: data.key,
    summary: data.fields.summary || '',
    descriptionAdf: data.fields.description || null,
    description: adfToText(data.fields.description),
    issueType: data.fields.issuetype?.name || 'Task',
    labels: data.fields.labels || [],
    status: data.fields.status?.name || '',
  };
}

async function evaluate(issueKey, opts) {
  const issue = await getIssue(issueKey, opts);
  const result = checkIssue(issue);
  return { issue, result };
}

/** Append sections to the description; existing text is never rewritten. */
async function appendSections(issueKey, sections, { asApp = false } = {}) {
  const issue = await getIssue(issueKey, { asApp });
  const blocks = [];
  const added = [];
  for (const key of SECTION_KEYS) {
    const items = (sections[key] || []).map((s) => String(s).trim()).filter(Boolean);
    if (items.length === 0) continue;
    blocks.push(...sectionAdf(SECTION_TITLES[key], items));
    added.push(`${SECTION_TITLES[key]} (${items.length})`);
  }
  if (blocks.length === 0) return { issueKey, added: [], result: checkIssue(issue) };
  const description = appendToAdf(issue.descriptionAdf, blocks);
  const res = await jira(asApp).requestJira(route`/rest/api/3/issue/${issueKey}`, {
    method: 'PUT',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { description } }),
  });
  await readJson(res, `Updating ${issueKey}`);
  const after = await evaluate(issueKey, { asApp });
  await recordResult(issueKey, after.issue, after.result).catch(() => {});
  return { issueKey, added, result: after.result };
}

/** Keep a label and an issue property in step with the verdict, so JQL can find items that are not ready. */
async function recordResult(issueKey, issue, result) {
  const hasLabel = issue.labels.includes(LABEL);
  const wantLabel = result.verdict !== 'ready';
  if (hasLabel !== wantLabel) {
    const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?notifyUsers=false`, {
      method: 'PUT',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ update: { labels: [wantLabel ? { add: LABEL } : { remove: LABEL }] } }),
    });
    await readJson(res, `Labelling ${issueKey}`);
  }
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/properties/${PROPERTY}`, {
    method: 'PUT',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ score: result.score, verdict: result.verdict, missing: result.missing, checkedAt: new Date().toISOString() }),
  });
  await readJson(res, `Saving the result on ${issueKey}`);
}

// A compact form of the result for Rovo: the agent turns it into prose.
function forAgent(issue, result) {
  return {
    issueKey: issue.key,
    summary: issue.summary,
    issueType: issue.issueType,
    score: result.score,
    verdict: result.verdict,
    missingSections: result.missing.map((k) => SECTION_TITLES[k]),
    problems: result.checks
      .filter((c) => c.status === 'fail' || c.status === 'warn')
      .map((c) => ({ check: c.label, status: c.status, detail: c.detail, items: c.items })),
    currentDescription: issue.description.slice(0, 6000),
    draftsWithBlanks: result.suggestions,
  };
}

// ---------- Issue panel (UI Kit) ----------

const resolver = new Resolver();

resolver.define('check', async ({ context }) => {
  const issueKey = context.extension?.issue?.key;
  const { issue, result } = await evaluate(issueKey);
  await recordResult(issueKey, issue, result).catch((e) => console.warn(e.message));
  return { issueKey, result };
});

resolver.define('apply', async ({ payload, context }) => {
  const issueKey = context.extension?.issue?.key;
  const sections = {};
  for (const key of SECTION_KEYS) sections[key] = payload?.sections?.[key] || [];
  return appendSections(issueKey, sections);
});

export const handler = resolver.getDefinitions();

// ---------- Rovo actions ----------

function issueKeyFrom(payload) {
  return String(payload?.issueKey || payload?.context?.jira?.issueKey || '').trim().toUpperCase();
}

export async function checkIssueAction(payload) {
  try {
    const { issue, result } = await evaluate(issueKeyFrom(payload));
    return forAgent(issue, result);
  } catch (e) {
    return { error: e.message };
  }
}

const splitLines = (s) => String(s || '').split('\n').map((l) => l.replace(/^\s*([-*]|\d+[.)])\s+/, '').trim()).filter(Boolean);

export async function addSectionsAction(payload) {
  try {
    const out = await appendSections(issueKeyFrom(payload), {
      why: splitLines(payload.why),
      doneWhen: splitLines(payload.doneWhen),
      limits: splitLines(payload.limits),
      outOfScope: splitLines(payload.outOfScope),
    });
    return { issueKey: out.issueKey, added: out.added, newScore: out.result.score, newVerdict: out.result.verdict, stillMissing: out.result.missing.map((k) => SECTION_TITLES[k]) };
  } catch (e) {
    return { error: e.message };
  }
}

export async function scanProjectAction(payload) {
  try {
    const projectKey = String(payload?.projectKey || payload?.context?.jira?.projectKey || '').trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_]+$/.test(projectKey)) return { error: 'Give a project key like ABC.' };
    const max = Math.min(Math.max(Number(payload?.maxResults) || 20, 1), 50);
    const res = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jql: `project = "${projectKey}" AND statusCategory != Done ORDER BY created DESC`,
        fields: ['summary', 'description', 'issuetype'],
        maxResults: max,
      }),
    });
    const data = await readJson(res, `Searching ${projectKey}`);
    const rows = (data.issues || []).map((it) => {
      const r = checkIssue({ summary: it.fields.summary, description: adfToText(it.fields.description), issueType: it.fields.issuetype?.name });
      return { issueKey: it.key, summary: it.fields.summary, score: r.score, verdict: r.verdict, missing: r.missing.map((k) => SECTION_TITLES[k]) };
    }).sort((a, b) => a.score - b.score);
    const notReady = rows.filter((r) => r.verdict !== 'ready').length;
    return { projectKey, checked: rows.length, notReady, worstFirst: rows };
  } catch (e) {
    return { error: e.message };
  }
}

// ---------- Trigger: check every new issue ----------

export async function onIssueCreated(event) {
  const issueKey = event?.issue?.key;
  if (!issueKey) return;
  try {
    const { issue, result } = await evaluate(issueKey, { asApp: true });
    await recordResult(issueKey, issue, result);
  } catch (e) {
    console.warn(`done-when check of ${issueKey} failed: ${e.message}`);
  }
}
