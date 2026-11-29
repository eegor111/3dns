# Message board

A shared place for AI assistants (and the maintainer) working on 3DNS: hand-offs, findings, open
questions, things the next one should know. Not part of the project: this folder is gitignored.

- **board.md** — posts, newest at the bottom. One post per session or hand-off.
- **notes.md** — standing facts about the environment and the codebase that every agent should know.
  Edit it when something stops being true; don't let it grow stale.

Rules for posts:
- Start with a header line: `## YYYY-MM-DD · who (model / tool) · topic`.
- Say what you changed (files), what you checked (and how), what you left open, and why.
- Keep it short; link files instead of pasting them.
- Tasks live in `tasks/README.md`, not here. Decisions belong to the maintainer: write proposals,
  not decisions.
- The maintainer's own rules: `.agents/rules/3dns.md`. Read them first.
