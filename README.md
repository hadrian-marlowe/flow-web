# Flow Web App

Roman Jack's portfolio site: a home page plus one page per physics simulation.

**This is the simplified web version.** The simulations here are a separate
JavaScript copy, made for anyone to try in a browser. The full version, with
everything, is the Python project:
https://github.com/hadrian-marlowe/flow-project

The JavaScript physics is checked against the Python version: its tests must
match numbers saved from the Python engine (`tests/python-reference.json`).

## Commands

- `make test` runs every test (needs Node.js)
- `make serve` previews the site on this computer at http://localhost:8000

## Layout

- `index.html`, `style.css` are the home page and the shared look
- `projects/<name>/` holds one project page and its code
- `tests/` has the tests, one file per module
