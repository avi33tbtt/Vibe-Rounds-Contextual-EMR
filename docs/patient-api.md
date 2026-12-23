# Patient API contract, version 1

For the PHR and CIP. Examples for each call are in `packages/core/fixtures/patient-api/`; a test replays them against
the API. `<...>` marks a value that differs each time.

JSON in and out. Errors are `{ "error": "text" }`, safe to show: 400 bad input, 401 not signed in or wrong
invite or password, 409 user name taken, 500 server error. Use HTTPS outside a local machine.

## Sign-in

- `POST /api/patient/join`: `code`, `username`, `password`. The code comes from the clinic, works once, for 7 days.
  A user name is 3 to 40 of `a-z 0-9 . _ -`; a password is 10 to 200 characters.
- `POST /api/patient/login`: `username`, `password`. Five wrong passwords lock the account for 15 minutes.

Both return `token` and `expiresInSeconds`. Send `Authorization: Bearer <token>` on every other call. The token
decides which patient is read or written; no call takes a patient id.

## `GET /api/patient/tasks`

Running assignments that have not ended. Some may not have started: check `start`.

| Key | Meaning |
|---|---|
| `assignmentId` | Send it back with each value |
| `formId`, `version`, `formTitle` | The form the field came from |
| `frequency` | `once`, `daily`, `weekly` or `monthly`. A request to the patient; the EMR does not enforce it |
| `start`, `end` | Dates; `end` may be null |
| `field` | `id`, `label`, `type` (`decimal`, `integer`, `boolean`, `choice`, `date`, `text`), and where set `unit`, `code`, `options` |

Rules and clinician alert wording are never sent. A stopped task disappears from the list.

## `POST /api/patient/submit`

`channel` (`phr`, the default, or `cip`) and `entries`, 1 to 100 of:

| Key | Meaning |
|---|---|
| `id` | Chosen by the sender, 8 to 64 letters, digits or dashes. Use a UUID and keep it until answered |
| `assignmentId` | From tasks |
| `value` | As the field's `type`; for `choice`, the option's `value` |
| `unit` | Optional; the field's unit if left out. Another unit is stored as sent, not converted, and flagged to the clinic |
| `effective` | When the value was taken: `YYYY-MM-DD`, or with time and zone |

The reply has one result per entry, each saved or not on its own:

- `saved`
- `duplicate`: the same entry was already saved. Treat as sent.
- `rejected`, with `reason`: nothing saved. Show it; do not resend unchanged.

The same `id` with different content is rejected. After a network failure, send the same entries again.
A value taken before a task was stopped is still accepted.

## `GET /api/patient/history`

The patient's own entries from every channel, newest first, at most 500. Values taken in the clinic are not
included. `value` is what the patient sent; `enteredInError: true` means the clinic has struck it out.
