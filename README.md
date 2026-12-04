# cinematic-deck

A [Claude Code](https://claude.com/claude-code) skill that turns a talk outline into a **cinematic, animated presentation in one self-contained HTML file**. Every slide is drawn live with WebGL and three.js: shader backgrounds, 3D and particle scenes, charts that draw themselves and morph, custom transitions, bloom and film grain, synthesized sound effects, speaker notes and an overview grid. It runs offline from disk, and a typical deck is about 1 MB.

![Every beat and transition of the bundled 4-scene example](docs/preview.jpg)

## Install

You need Claude Code, Node.js 18 or newer, and Google Chrome (used to screenshot and benchmark decks headlessly).

```bash
git clone https://github.com/cliu238/cinematic-deck ~/.claude/skills/cinematic-deck
cd ~/.claude/skills/cinematic-deck && npm install
```

It also works inside a project (`<project>/.claude/skills/cinematic-deck`). Start a new Claude Code session, or run `/reload-skills`. Embedding fonts is optional and needs `pip install fonttools brotli`.

Update with `git pull`; remove by deleting the folder.

## Use

Ask Claude Code for the talk, for example:

- "Turn this outline into a cinematic HTML deck"
- "Make a WebGL presentation with 3D scenes and animated transitions for my talk"

Claude storyboards the talk, scaffolds a deck folder from `template/`, writes one small scene file per slide, then builds and screenshots every beat and fixes what it sees. You get `dist/<name>.html` and an editable source folder.

Keys while presenting: → next, ← back, F fullscreen, N notes, P notes window, O overview, A autoplay, M sound, `.` black screen.

## What's inside

| Path | |
|---|---|
| `SKILL.md` | the workflow and rules Claude follows |
| `engine/` | the reusable runtime: render pipeline, beats, transitions, text, shapes, sound, UI |
| `template/` | a working 4-scene example deck |
| `scripts/` | `new-deck`, `build` (single-file bundle), `capture` (screenshots and contact sheet), `bench` (frame cost), `subset-font.py` |
| `references/` | API reference, design playbook, shader recipes, QA, performance and delivery notes |

## License

MIT, see [LICENSE](LICENSE). Built decks bundle [three.js](https://threejs.org) (MIT); the build keeps its license banner.
