# How to work a task

Load as little as possible.

1. Read this file and `tracker/STATUS.md`.
2. Open only the current phase file in `tracker/`.
3. Read only the plan files that phase lists.
4. Do **one task**. Open only the code files it needs.
5. Check it against "Done when". Mark `[x]` only if it was really checked; use `[!]` for blocked and say why.
6. Add one line under Notes, update `tracker/STATUS.md`, commit with the task ID (e.g. `E0.1: ...`).

Rules: synthetic data only. Never commit keys, tokens or patient data. Keep each doc file under about 100 lines and code
files small; split them if they grow.

Prompt to use: "Follow AGENT.md and do the next task."

- Terminology: build on demo codes or codes from the data. The owner adds real files later; keep a loader path for them, never commit them, and never guess a code.
