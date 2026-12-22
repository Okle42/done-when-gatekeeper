# Done-When Gatekeeper

A Forge app for Jira that answers one question before work starts:
**can someone else build this, and a third person check it, without asking what "done" means?**

It reads a work item and checks for five things:

| Check | What passes | Example of a fail |
|---|---|---|
| **Done when** | Acceptance checks that name something you can see: a command and its output, a status code, a screen and what it shows, a number | No acceptance criteria at all |
| **Checkable** | No vague words in the criteria | "Search should be fast", "results are user-friendly" |
| **Limits** | Time, size and load limits as numbers, with how they are measured (at what size or load) and a margin below the limit | "Export must be quick"; "under 1 s" with no load stated |
| **Out of scope** | What not to touch | Nothing ruled out, so the item grows while it is built |
| **Why** | One line on the goal | No reason given |

It also flags open questions (`TBD`, `and/or`, `??`) and items too big to accept in one review.

## Where it comes from

We ran a team of three AI coding agents (planner, builder, checker) on a four-stage build with no
human steering. The work items that came back from review were the ones that did not say exactly how
"done" would be checked, stated a limit without a measured margin, or left the scope open. Those rules
work the same for human teams. This app turns them into a gate that sits on every Jira issue.

## What it does

- **Issue panel** (`jira:issuePanel`, UI Kit): a score from 0 to 100 and a verdict — *Ready to build*,
  *Needs work*, *Not ready* — with every problem and a rewrite hint (for example
  `"fast" → responds in under ___ ms at the p95, measured with ___ requests in flight`).
  For the missing sections it drafts text you can edit, tick and **append to the description**.
  Existing text is never changed.
- **Rovo agent** *Done-When Gatekeeper* (`rovo:agent`) with three actions (`action`):
  - `check-issue` (GET) — the check above, for the issue in context or a named key.
  - `add-sections` (UPDATE) — appends the sections the user approved. The agent fills the `___`
    blanks from the issue's context and asks for values it cannot know, instead of inventing them.
  - `scan-project` (GET) — checks up to 50 open issues of a project and lists them worst first.
- **Trigger** on `avi:jira:created:issue`: every new issue is checked. Items that are not ready get the
  label `needs-done-when`, and the score is stored in the issue property `done-when-gatekeeper`, so
  `labels = needs-done-when` finds the backlog that needs attention.

The checks are deterministic code (`src/checker.js`), not a prompt: the same issue always gets the same
score, and the agent uses the language model only for drafting. The rules are tested with
`npm test` (Node's built-in test runner).

## Install (judges)

1. Open the installation link from the submission and pick your Jira Cloud site.
2. Open any issue. The **Done-When Gatekeeper** panel button is in the issue's panel area (above Activity);
   click it to open the panel.
3. For the agent: open Rovo chat in Jira and choose **Done-When Gatekeeper**, or type `/ai` in an issue
   and pick it. Try "Is this issue ready to build?" on an open issue.
4. Create a new issue with a one-line description; within about a minute it has the label
   `needs-done-when`.

No configuration is needed. The app reads and edits issues as the signed-in user (the panel and the
agent actions) and labels new issues as the app (the trigger). Scopes: `read:jira-work`, `write:jira-work`.

Rovo must be enabled on the site for the agent. The panel and the trigger work without Rovo.

## Build and deploy

```sh
npm install
npm test                 # checker rules
forge register           # once, sets app.id in manifest.yml
forge deploy
forge install --product jira --site <your-site>.atlassian.net
```

## Layout

| Path | What it is |
|---|---|
| `manifest.yml` | Modules: issue panel, Rovo agent, three actions, trigger |
| `src/checker.js` | The rules, scoring and drafts. No Forge imports |
| `src/adf.js` | Reads the Jira description (ADF) as text and builds appended sections |
| `src/index.js` | Resolver for the panel, action handlers, trigger |
| `src/frontend/index.jsx` | The panel (UI Kit) |
| `prompts/agent.txt` | The agent's instructions |
| `test/` | Tests for the rules and the ADF handling |

## License

MIT
