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

1. Open the [installation link](https://developer.atlassian.com/console/install/5756c0c2-b7cb-4648-bd26-d27c1ce823b6?signature=AYABePYzC5A3nnAci%2B5sA6RwxWsAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBA6hTAYU5coIP0SeZtBdmtgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDE9by7QFoYYCUwFL2AIBEIA78AmzTKrT6SIrPOFASwI3YGIl2HRF7tHUb%2BpoVWLOJXDAhw%2FjSpaiBn%2F5TttzNbo%2BknyKm1EH6D%2BJYnAAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgF%2FzNh4l902j9EvVU%2FHSt%2BtAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMjgB3HJ5iwC4g9IO6AgEQgDv9YC7VnQpjzj9z9EojMxVWbIRGG0rcw1w4rLbikICsmYIxz56CkLuQkNQeETFC1eHMEcVPK3me8wP9ZwAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAZwyCrO%2FnTRVesS9GOKne20AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzY7qn%2FlzDIwuC%2FGH8CARCAO66LhDYNcbbBLkTr6XrRjI47t4zfrhYC9J6pNswoG4a7iOi7rGTawU9T%2BkoXZacst2j2xBguymil%2FLjVAgAAAAAMAAAQAAAAAAAAAAAAAAAAAFVC3ZMjNnGJTCpB%2FKYAVBX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIOkMUvgnbk6AzzFtGHKSzZvycwwmKhLbF4PvYKlGKbWAkwc5yfjSUJQ%2Bhhikfy%2FdFP7dOlP2rCx5xAa57WUUxjh28%3D&product=jira) and pick your Jira Cloud site.
2. Open any issue, click the **Apps** button next to the issue title and choose **Done-When Gatekeeper**.
   The panel opens under the description and checks the issue straight away.
3. For the agent: open Rovo chat in Jira (the site needs Rovo — Jira Standard or above, or a Forge demo site) and choose **Done-When Gatekeeper**, or type `/ai` in an issue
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
