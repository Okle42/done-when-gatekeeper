# Devpost submission draft (Codegeist 2026)

**Project name:** Done-When Gatekeeper

**Tagline (short):** Ship with confidence starts with a ticket that says what "done" means. A Jira gate that reads
the issue and its context, and drafts what is missing.

**Category:** Apps for Software Teams
**Bonus prize:** Best Agents (Rovo): `rovo:agent` with three `action` modules (GET, UPDATE, GET)

## Inspiration
We ran three AI coding agents (a planner, a builder and a checker) on a four-stage build with no human
steering. Almost every piece of work that came back from review had one of three problems:
- the ticket did not say how "done" would be checked;
- it gave a limit ("under 1 s") without saying at what load;
- it left the scope open.

Human teams lose time the same way: "what does done mean here?" gets asked in review, after the work is built.
The question matters more now that tickets are handed to AI agents, which do not ask. We wanted it answered
before work starts, on every Jira issue.

## What it does
- **Issue panel.** Scores the item 0–100 and gives a verdict: Ready to build, Needs work or Not ready.
  - It checks for a *Done when* section and for criteria that can be checked. Words like "fast",
    "user-friendly", "works properly" and "etc." do not count.
  - It checks for *Limits* stated as numbers with how they are measured, *Out of scope*, *Why*, open questions,
    and items too big for one review.
  - Every problem comes with a rewrite hint.
  - For missing sections it drafts text you can edit and append to the description. Your existing text is never
    changed.
- **It reads the context, not just the text.** The parent epic (a child item inherits its *Why*), issue links (an
  open *is blocked by* keeps the item from Ready), subtasks, comments (a `TBD` left in a comment is an open
  question) and linked pages. "Ready to build" means the item can start now. A failed check, an empty `___`
  blank or an open blocker keeps the score below 80.
- **Project page** *Done-When readiness*: how many open issues are ready to build, and the rest worst first with
  what each one is missing.
- **Trigger** on issue created and updated: every new or edited issue is checked. Items that are not ready get the
  label `needs-done-when` (removed once they are ready), and the score is stored as an issue property, so a JQL
  filter shows the backlog that needs attention.
- **Rovo agent**, Done-When Gatekeeper, with three actions:
  - `check-issue`, which also returns the linked context;
  - `add-sections`;
  - `scan-project`.

  It is instructed to fill the drafts' blanks from the issue and its context, to ask for values it cannot know
  instead of inventing them, and to write only after the user approves the text.

## How we built it
- Forge with UI Kit (`jira:issuePanel`, `jira:projectPage`), `rovo:agent` with `action` modules, and a `trigger` on
  `avi:jira:created:issue` and `avi:jira:updated:issue`.
- The Jira REST API: issue, parent, links and comments read; remote links; description update; labels; issue
  properties; JQL search.
- The rules are deterministic JavaScript with no Forge dependencies (`src/checker.js`). The panel, the project
  page, the agent and the trigger therefore give the same score for the same issue.
- 23 tests cover the rules, the ADF handling, and the three action handlers with Jira faked.
- The language model is used only where it helps: turning the drafts into text that fits the issue.

## Tested on a live Jira site
On a Jira Cloud development site (Dec 22), using the demo issues in `docs/demo-issues.md`:
- The panel scored them 10 (Not ready), 53 (Needs work) and 100 (Ready to build), the same as the unit tests.
- The trigger labelled the items that were not ready and left the ready one alone.
- *Add selected to description* appended the drafts as ADF, and the panel re-checked.
- A child story without a *Why* inherited it from its epic. An *is blocked by* link and a `TBD` in a comment were
  both reported.
- The project page listed the open issues worst first.

The live runs caught three bugs that the unit tests had missed, each fixed the same hour:
1. One of our own draft lines used the word "clean", which our checker then flagged as vague. A test now runs
   every draft through the vague-word check.
2. A full score showed as "99+".
3. Drafts appended with their blanks still empty scored 80, "Ready". Ready now requires that nothing is missing.

**The Rovo agent, in Rovo chat** (a Jira demo site with Rovo, Dec 22):
- "Which open issues in project MSD are not ready?" ran `scan-project` and listed the three worst with their scores
  and what each is missing.
- "Check MSD-17 and draft the missing sections" ran `check-issue`: the same score (25) and the same missing sections
  as the scan. It drafted *Why* and *Done when* from the issue and asked for the details it could not know.
- Not yet run through the agent: `add-sections` writing to an issue. It uses the code path the panel's
  *Add selected* button uses, which we tested live, and it is covered by the unit tests.

## Challenges
- **Telling a vague criterion from a checkable one without a model.** We match vague words as whole words and
  require an observable result: a number, a status, a command or a visible state. Soft words like "handles"
  are allowed when the line already names a measurable number.
- **Jira descriptions are ADF, not text.** We read them into lines for checking, and append new sections as ADF
  blocks, so nothing the author wrote is rewritten.

## Accomplishments
- The same score everywhere (panel, project page, agent and trigger), from one tested rule set.
- It uses what Jira already knows about the issue (parent, links, comments) instead of asking for it again.

## What we learned
The rules that made a team of AI agents reliable are the rules that make a ticket reliable for people:
- say how it will be checked;
- measure limits at a stated size, with a margin;
- name what is out of scope.

## What's next
- Read linked Confluence specs as part of the context.
- Per-project rule settings: custom vague-word lists, and required sections per issue type.
- A dashboard gadget showing the share of ready items over time.

## How it meets the technology requirement
A Forge app integrated with Jira and Rovo. It has a UI Kit issue panel and project page, a Rovo agent with three
Rovo actions, and a trigger.

## Testing instructions
1. Install with the link in the README.
2. Create an issue with the description "Make the export faster and make sure it works properly, etc." Within
   about a minute it has the label `needs-done-when`.
3. Open it. Click the **Apps** button next to the title and choose **Done-When Gatekeeper**. The panel shows
   *Not ready* with drafts.
4. Edit a draft, tick it and press **Add selected to description**. The score updates.
5. Open the project's **Done-When readiness** tab to see the whole backlog.
