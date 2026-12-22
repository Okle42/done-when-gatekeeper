# Demo issues (create these on the dev site, in this order)

## DEMO-1 — Make the export faster  (type: Task)
Description:
Users complain the CSV export is slow. Make it faster and make sure it works properly with big accounts, etc.

Expected: Not ready, low score. "faster" asks for a number; no Done when; no Out of scope.

## DEMO-2 — Show the customer's order in the support ticket  (type: Story)
Description:
Acceptance criteria:
- The order panel shows the order status
- It should be fast and user-friendly
- Unknown order ids are handled

Limits:
- Under 1 s

Expected: Needs work. Criteria 2 and 3 are vague; the limit has no load stated; no Out of scope.

## DEMO-3 — Same story, after the gatekeeper  (type: Story)
Description:
## Why
Support agents spend about 10 minutes per ticket finding the order, so they answer slower.

## Done when
- GET /orders/{id} returns 200 with the order's status and items
- An unknown id returns 404 with {"error":"not_found"}
- The order panel shows the status within 2 s of opening the ticket

## Limits
- p95 under 300 ms, measured with 50 requests in flight on the largest account (20,000 orders)

## Out of scope
- Editing orders from the panel
- Orders older than 2 years

Expected: Ready to build, 100.
