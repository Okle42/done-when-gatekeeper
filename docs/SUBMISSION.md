# Devpost submission draft (Codegeist 2026)

**Project name:** Done-When Gatekeeper

**Tagline (short):** A Jira gate that checks every work item says how "done" will be checked — and drafts what is missing.

**Category:** Apps for Software Teams
**Bonus prize:** Best Agents (Rovo) — `rovo:agent` with three `action` modules (GET, UPDATE, GET)

## Inspiration
We ran three AI coding agents — a planner, a builder and a checker — on a four-stage build with no
human steering. The work that came back from review was almost always work whose ticket did not say
how "done" would be checked, gave a limit ("under 1 s") without saying at what load, or left the
scope open. Human teams lose time the same way: the question "what does done mean here?" gets asked
in review, after the work is built. We wanted that question answered before work starts, on every
Jira issue.

## What it does
- An **issue panel** scores the item 0–100 and gives a verdict (Ready to build / Needs work / Not
  ready). It checks for a *Done when* section, criteria that can actually be checked (no "fast",
  "user-friendly", "works properly", "etc."), *Limits* stated as numbers with how they are measured,
  *Out of scope*, *Why*, open questions, and items too big for one review. Every problem comes with
  a rewrite hint. For missing sections it drafts text you can edit and append to the description —
  your existing text is never changed.
- A **Rovo agent**, Done-When Gatekeeper, uses three actions: `check-issue`, `add-sections` (only
  after the user approves the text) and `scan-project`, which lists a project's open issues worst
  first. The agent fills the blanks in the drafts from the issue's context and asks for the values
  it cannot know instead of inventing them.
- A **trigger** checks every new issue and labels the ones that are not ready `needs-done-when`, with
  the score stored as an issue property, so a JQL filter shows the backlog that needs attention.

## How we built it
Forge with UI Kit (`jira:issuePanel`), `rovo:agent` with `action` modules, a `trigger` on
`avi:jira:created:issue`, and the Jira REST API (issue read/update, labels, issue properties,
JQL search). The rules are deterministic JavaScript with no Forge dependencies (`src/checker.js`),
so the panel, the agent and the trigger give the same score for the same issue, and they are covered
by tests. The language model is only used where it helps: turning the drafts into text that fits
the issue.

## Tested on a live Jira site
On a Jira Cloud development site (Dec 22), with the three demo issues in `docs/demo-issues.md`:
the panel scored them 10 (Not ready), 53 (Needs work) and 100 (Ready to build) — the same scores
as the unit tests; the trigger labelled the first two `needs-done-when` and left the ready one
alone; *Add selected to description* appended the drafts as ADF and the panel re-checked.
The live run also caught two bugs that the unit tests had missed, both fixed the same hour:
one of our own draft lines used the word "clean", which our checker then flagged as vague (a new
test now runs every draft through the vague-word check), and a full score showed as "99+".

## Challenges
- Telling a vague criterion from a checkable one without a model: we match vague words as whole
  words and require an observable result (a number, a status, a command, a visible state).
- Jira descriptions are ADF, not text: we read them into lines for checking and append new sections
  as ADF blocks, so nothing the author wrote is rewritten.

## Accomplishments
- The same score everywhere (panel, agent, trigger), from one tested rule set.
- The agent never writes without approval, and never invents a number it cannot know.

## What we learned
The rules that made a team of AI agents reliable are the rules that make a ticket reliable for
people: say how it will be checked, measure limits at a stated size with a margin, and name what is
out of scope.

## What's next
Per-project rule settings (custom vague-word lists, required sections per issue type), a dashboard
gadget for the share of ready items over time, and a Confluence macro for specs.

## How it meets the technology requirement
A Forge app (manifest, UI Kit issue panel, Rovo agent, three Rovo actions, a trigger) integrated
with Jira and Rovo.

## Testing instructions
See the README "Install (judges)". Create an issue with the description
"Make the export faster and make sure it works properly" — the panel shows *Not ready* with drafts;
tick *Done when* and *Out of scope*, press *Add selected to description*, and the score updates.
