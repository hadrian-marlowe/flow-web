# CLAUDE.md

This is the website for the coursework project in `~/Projects/flow-project`.
Follow every rule in `~/Projects/flow-project/CLAUDE.md` here too (tests with
every change, `make test` before saying anything is done, feature branches
named `feature/<short-name>`, never commit to `main`, no git worktrees,
squash-merge only when the teacher has approved, plain-language explanations,
physics lines marked, settings at the top of each file).

Also for this repo:

- The Python version in `flow-project` is the full one. This site is a
  simplified JavaScript copy; its physics must match the Python numbers in
  `tests/python-reference.json` (made by `python -m src.flow_project.js_reference`).
- Never rewrite the student's words on the site. Spelling and grammar fixes only.
- All internal links are relative, so the site can move to a new address.
- No npm packages, no build step. `make test` runs `node --test tests/`.
- Design: `flow-project/docs/superpowers/specs/2026-12-10-portfolio-site-design.md`.
  Plan: `flow-project/docs/superpowers/plans/2026-12-10-portfolio-site.md`.
