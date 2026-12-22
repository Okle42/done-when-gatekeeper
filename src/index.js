import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { checkIssue, parseSections, SECTION_TITLES, SECTION_KEYS } from './checker.js';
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

const isDone = (status) => status?.statusCategory?.key === 'done';

function parentInfo(key, summary, descriptionAdf) {
  const text = adfToText(descriptionAdf);
  const { sections } = parseSections(text);
  const firstLine = text.split('\n').map((l) => l.trim()).find(Boolean);
  return { key, summary: summary || '', why: sections.why.length ? sections.why : (firstLine ? [firstLine] : []) };
}

/** Context from the issue's own fields; the parent's description comes from `parents` (key -> info). */
function contextFromFields(fields, parents = {}) {
  const ctx = { parent: null, links: [], subtasks: [], comments: [], specLinks: [] };
  if (fields.parent?.key) ctx.parent = parents[fields.parent.key] || { key: fields.parent.key, summary: fields.parent.fields?.summary || '', why: [] };
  for (const link of fields.issuelinks || []) {
    const other = link.inwardIssue || link.outwardIssue;
    if (!other) continue;
    const relation = link.inwardIssue ? link.type?.inward : link.type?.outward;
    ctx.links.push({
      key: other.key,
      summary: other.fields?.summary || '',
      status: other.fields?.status?.name || '',
      done: isDone(other.fields?.status),
      relation: relation || '',
      blocksThis: !!link.inwardIssue && /blocked by|depends on/i.test(relation || ''),
    });
  }
  ctx.subtasks = (fields.subtasks || []).map((t) => ({ key: t.key, summary: t.fields?.summary || '', done: isDone(t.fields?.status) }));
  ctx.comments = (fields.comment?.comments || []).slice(-20).map((c) => ({ author: c.author?.displayName || '', text: adfToText(c.body) }));
  return ctx;
}

/** Read what surrounds the issue: parent, links, subtasks, comments, linked pages. Never fails the check. */
async function readContext(issueKey, fields, asApp) {
  const get = async (path, what) => readJson(await jira(asApp).requestJira(path, { headers: { Accept: 'application/json' } }), what);
  const parents = {};
  try {
    if (fields.parent?.key) {
      const p = await get(route`/rest/api/3/issue/${fields.parent.key}?fields=summary,description`, `Reading parent ${fields.parent.key}`);
      parents[p.key] = parentInfo(p.key, p.fields.summary, p.fields.description);
    }
  } catch (e) { console.warn(e.message); }
  const ctx = contextFromFields(fields, parents);
  try {
    const remote = await get(route`/rest/api/3/issue/${issueKey}/remotelink`, `Reading links of ${issueKey}`);
    ctx.specLinks = (remote || []).map((r) => ({ title: r.object?.title || r.object?.url || '', url: r.object?.url || '' })).filter((r) => r.url);
  } catch (e) { console.warn(e.message); }
  return ctx;
}

async function getIssue(issueKey, { asApp = false, withContext = true } = {}) {
  if (!ISSUE_KEY.test(String(issueKey || ''))) {
    throw new Error(`"${issueKey}" is not an issue key like ABC-123.`);
  }
  const res = await jira(asApp).requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=summary,description,issuetype,labels,status,parent,issuelinks,subtasks,comment`,
    { headers: { Accept: 'application/json' } },
  );
  const data = await readJson(res, `Reading ${issueKey}`);
  const context = withContext ? await readContext(data.key, data.fields, asApp) : null;
  return {
    context,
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
  const issue = await getIssue(issueKey, { asApp, withContext: false });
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
    linkedContext: issue.context && {
      parent: issue.context.parent,
      links: issue.context.links,
      subtasks: issue.context.subtasks,
      comments: issue.context.comments.map((c) => ({ author: c.author, text: c.text.slice(0, 600) })),
      linkedPages: issue.context.specLinks,
    },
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

resolver.define('scan', async ({ context }) => {
  const projectKey = context.extension?.project?.key;
  return scanProject(projectKey, 50);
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
    return await scanProject(projectKey, payload?.maxResults);
  } catch (e) {
    return { error: e.message };
  }
}

async function scanProject(projectKey, maxResults) {
  {
    const max = Math.min(Math.max(Number(maxResults) || 20, 1), 50);
    const res = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jql: `project = "${projectKey}" AND statusCategory != Done ORDER BY created DESC`,
        fields: ['summary', 'description', 'issuetype', 'parent', 'issuelinks', 'subtasks', 'comment'],
        maxResults: max,
      }),
    });
    const data = await readJson(res, `Searching ${projectKey}`);
    // Parents' descriptions in one more search, so the scan scores like the panel does.
    const parentKeys = [...new Set((data.issues || []).map((it) => it.fields.parent?.key).filter(Boolean))];
    const parents = {};
    if (parentKeys.length) {
      try {
        const pres = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({ jql: `key in (${parentKeys.join(',')})`, fields: ['summary', 'description'], maxResults: 50 }),
        });
        for (const p of (await readJson(pres, 'Reading parents')).issues || []) parents[p.key] = parentInfo(p.key, p.fields.summary, p.fields.description);
      } catch (e) { console.warn(e.message); }
    }
    const rows = (data.issues || []).map((it) => {
      const r = checkIssue({ summary: it.fields.summary, description: adfToText(it.fields.description), issueType: it.fields.issuetype?.name, context: contextFromFields(it.fields, parents) });
      return { issueKey: it.key, summary: it.fields.summary, score: r.score, verdict: r.verdict, missing: r.missing.map((k) => SECTION_TITLES[k]) };
    }).sort((a, b) => a.score - b.score);
    const notReady = rows.filter((r) => r.verdict !== 'ready').length;
    return { projectKey, checked: rows.length, notReady, worstFirst: rows };
  }
}

// ---------- Trigger: check every new or edited issue ----------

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
