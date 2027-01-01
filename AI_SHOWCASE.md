# AI Workflow Showcase — Booth Boss Rush

An honest log of how AI tools were used to build this game, and where human
judgment overruled or retuned the machine output.

## Constraint framing (human)

The brief came first, before any generation: a booth mini-game for fans in a
queue — 30–60 seconds per run, zero learning curve, readable on a big screen
by onlookers, one input, a grade at the end, no external assets, free tools
only. Every AI output below was judged against those constraints.

## Concept and copy drafting (AI-assisted)

A free-tier LLM was used to draft, in one pass:

- Three original boss concepts (name, title, canvas-drawable visual brief,
  personality line) with an explicit "no existing game IP" constraint. The
  Glitch Gremlin / Queue Crasher / Final Frame trio survived almost as-is;
  the visuals were then hand-drawn as Canvas shapes in code.
- English UI copy: tagline, how-to-play lines, crit callouts, rank flavor
  lines. Edited for brevity — booth text must read at three metres.
- A first balance table (click damage, crit multiplier, combo tiers, boss HP,
  score formula, grade thresholds) and a methodology paragraph draft.

## Balance retuning (human, after simulation)

The AI's first numbers assumed 6–8 clicks/second, which is not sustainable
for a casual fan tapping a weak point. Boss HP was cut from 1,600/2,400/3,400
to **800/1,150/1,500** after estimating realistic damage output
(~4 taps/s with ~25% crits for a skilled player ≈ 40s clear; ~2.5 taps/s for a
first-timer ≈ a close loss on the final boss — the "one more go" zone).
Grade thresholds were re-anchored to the new score ceiling.

## Implementation (AI pair-programming + human integration)

The game itself — Canvas rendering, boss art, dodge telegraphs, combo system,
WebAudio-synthesized SFX, attract mode, local leaderboard — was written with
AI coding assistance and integrated/tested by hand: syntax checks, headless
browser screenshots of every screen state, and a logic pass over the full
loop (start → fight → dodge → results → restart). Bugs found in that pass
were fixed before delivery; the demo-state URL parameters
(`?state=play|boss2|boss3|dodge|results`) were kept deliberately so every
screen can be screenshot and regression-checked in seconds.

## JetBrains tooling

The project was opened and indexed in **IntelliJ IDEA 2026.3**
(build IU-263.7307.200), using its free core functionality — no paid
trial, subscription, or card was involved. In the IDE we:

- Trusted and opened the `booth-boss-rush` folder as a project and let
  IDEA index it (HTML/CSS/JavaScript/Markdown all recognised).
- Opened `game.js` in the editor, where IDEA's JavaScript analysis ran
  over the full game loop with inferred type hints; the file passed
  inspection with no errors flagged.
- Marked the project root as a Sources Root, which generated the
  `.idea/` project configuration committed in this repository
  (`modules.xml`, `misc.xml`, `vcs.xml`, `booth-boss-rush.iml`).

That `.idea/` directory is the on-disk evidence of the JetBrains
tooling step; it was produced by the IDE itself, not written by hand.

## What AI did not do

- No AI-generated images, audio, or fonts: all art is code-drawn shapes and
  all sound is synthesized, keeping the project free of third-party IP.
- No auto-submission or auto-publishing: a human playtests and approves the
  finished game before anything is submitted anywhere.
