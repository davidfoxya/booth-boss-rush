# Booth Boss Rush

**60 seconds. Three bosses. One queue. Tap to win.**

A booth mini-game built for event floors: fans waiting in line get a complete
boss-rush arc — three escalating bosses, weak-point crits, dodge telegraphs,
combo multipliers and an S/A/B/C grade — in a single 60-second run with zero
learning curve. Designed for a big screen with onlookers: huge type, high
contrast, one input that is immediately meaningful.

![Attract screen](screenshots/attract.png)
![Boss fight](screenshots/boss3.png)
![Results](screenshots/results.png)

## How to play

1. **Tap / click the boss** (or press **Space**) to attack. Your challenger
   dashes toward your tap, so one input both moves and attacks.
2. **Hit the glowing weak point** for a **3× CRIT**. It wanders around the
   boss body — tracking it is the skill shot.
3. **Dodge the red lanes.** When a warning lane appears, click the ground
   outside it (or use **← / →** or **A / D**) before it strikes. Getting
   caught stuns you for 0.9s and resets your combo.
4. Chain hits to build your **combo multiplier** (×1.25 at 5, ×1.5 at 10,
   ×2.0 at 20). Beat all three bosses before the 60-second timer ends.

### The bosses (all original)

| # | Boss | HP | Gimmick |
|---|------|----|---------|
| 1 | **Glitch Gremlin** — The Frame-Drop Imp | 800 | Slow weak point, single dodge lane. Learn the ropes. |
| 2 | **Queue Crasher** — The Line-Cutting Colossus | 1,150 | Faster weak point, more frequent lanes. |
| 3 | **Final Frame** — The Showstopper | 1,500 | Fastest weak point, **two** dodge lanes at once. |

### Scoring

`Score = damage dealt + 500 × bosses defeated + 50 × crits + 20 × max combo + 100 × seconds left (on clear)`

Grades: **S** ≥ 8,000 · **A** ≥ 6,500 · **B** ≥ 4,500 · **C** below.
Top 5 scores are kept in `localStorage` and shown on the attract screen —
perfect for a booth leaderboard. After a run, the game returns to the attract
screen automatically, ready for the next fan.

## Run it

No build step, no dependencies, no network. Either:

- Open `index.html` in any modern browser, or
- Serve the folder: `python3 -m http.server 8000` then visit
  `http://localhost:8000`.

Works offline. Mouse, touch and keyboard are all supported.
**M** = mute, **F** = fullscreen (booth mode).

## Methodology

Booth games live or die on queue turnover: a fan must understand the game
from three metres away, finish before the line moves, and leave with a result
worth showing the person behind them. Booth Boss Rush compresses a full game
arc into 60 seconds to solve exactly that. One input — tap — is immediately
meaningful, so there is no tutorial; three escalating bosses create pace and a
spectator story ("she's on the last boss with 9 seconds left!"); weak-point
crits and combo multipliers reward skill without adding buttons; red dodge
lanes keep both player and onlookers shouting; and the S–C grade plus local
top-5 leaderboard give every run a shareable ending and a reason for the next
person in line to step up. Everything is drawn with Canvas shapes and
synthesized with WebAudio — no external assets — so it runs on any booth
laptop or tablet, offline, at a stable frame rate.

## Tech

- Pure HTML5 Canvas + vanilla JavaScript (`index.html`, `style.css`, `game.js`)
- WebAudio-synthesized sound effects (no audio files, no copyrighted music)
- All artwork is original and drawn in code; no third-party IP
- `localStorage` leaderboard; responsive 16:9 stage for big screens and phones

## License

MIT — see [LICENSE](LICENSE).
