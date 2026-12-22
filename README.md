# Pixel TV

An animated 8-bit, console-era theme for Claude Code, with a pixel CRT TV that keeps an eye on your usage.

![pixel-tv in the Claude desktop app: a pixel night scene with a castle, a lit city skyline and pines behind the chat, and a side pane with a CRT TV showing 5-hour, 7-day and context usage, a RUNNING AGENTS window where three pixel players sit at controllers, each tagged with the model it runs on, a 5-hour burn-rate chart and a quest log](docs/screenshot.webp)

## What you get

**A usage pane** beside the chat:

- **The TV**: a wood-cabinet CRT showing your **5-hour** and **7-day** usage and how full this session's **context** is, each as a 10-block meter (green, then yellow from 50%, red from 80%), with reset countdowns.
- **Running agents**: a window under the TV where pixel players sit down with controllers while work runs in the background. Each subagent, background shell and scheduled task gets a player labeled with its name, and a subagent's tag also names the model it runs on (`P2 HAIKU 5.5`). A background shell is tagged `SHELL` (`P2 SHELL`), even when its command runs Claude. A `claude -p` run gets a player only when it runs as a background shell. Players are numbered from P2, since you're player 1. Three players are seated at a time, and `+N` counts the rest. A player gets up when its work ends. If one ever gets stuck, `/tv clear` empties the floor. In a terminal, the pane lists the players on a `PLAYERS` line.
- **5HR burn rate**: a stepped pixel chart of the 5-hour window, with a dotted projection and a verdict: `LIMIT IN 2H 38M`, `ON PACE: 72% AT RESET`, or `HOLDING STEADY`. Readings are kept across sessions, since the window spans them.
- **Quest log**: an RPG text box narrating each turn: your messages, each tool call (`> READS auth.test.ts`, `> CASTS npm test`, `> SUMMONS AN ALLY`) with a check or an X, and `* QUEST COMPLETE! 5 MOVES *` at the end. What Claude Code sends itself gets a line in words: a finished task's summary as `NEWS: …`, a subagent's or another session's message as `AN ALLY SENDS WORD`.

The pane fits the window's height with no scroll bar: the quest log grows to fill the room and drops off when the window is short, then the chart, and on a very short window the TV shrinks. In the desktop app the pane opens by itself; in a terminal, type `/tv` to open it, and it draws as text.

**A theme** for the desktop app:

- An animated pixel backdrop: a night sky with stars, a cratered moon and a shooting star (a blue day sky in light mode), drifting clouds, a castle, a lit city skyline, hills and pines.
- A parade of original characters who take turns running along the ground every 48 seconds, in an order shuffled each session: a penguin in a scarf, a knight, a little dragon, a one-eyed city-stomping monster, and a bearded plumber with a plunger.
- Monospace text in square, dialog-box message styling with hard shadows.
- Short square-wave sound cues (sending, tool calls, prompts, errors, compacting, finishing). They play once you turn on the speaker in the session's title bar.

With reduced motion turned on, the backdrop holds still.

### Turning the theme off

`/pixel-theme off` puts the app back to its default look, and `/pixel-theme on` brings the theme back. The choice is remembered across sessions, and `/pixel-theme` on its own says which is on. The usage pane isn't affected; close it from its tab, and reopen it with `/tv`.

**A note on CPU.** Animated backdrops are new in the desktop app, and drawing one costs noticeable CPU while it's on screen, mostly in the app's renderer process. pixel-tv keeps its own share low: every animation moves in steps on a shared one-second beat, and nothing animates offstage. In testing, though, most of the cost came from having a backdrop at all, which is outside a mod's control. If battery life matters more than the scenery, `/pixel-theme off` removes it.

## Requirements

- Claude Code 2.1.330 or later. Older versions refuse to install it, since the animated backdrop needs a recent build.
- The theme (backdrop, colors, message styling and sounds) shows in the Claude desktop app. In a terminal you get the usage pane as text.
- In the desktop app, the theme and the usage pane appear once you send the first message in a new session. Clicking **+ New** opens an empty session, and Claude Code (with its plugins) starts when you send something.

## Install

At the prompt of a terminal session:

```
/plugin install pixel-tv --marketplace asyrewicze/pixel-tv-cc
```

Answer `y` to add the marketplace, then pick a scope (user scope loads it in every session).

From a shell:

```bash
claude plugin install pixel-tv --marketplace asyrewicze/pixel-tv-cc
```

Or in two steps, adding the marketplace first:

```bash
claude plugin marketplace add asyrewicze/pixel-tv-cc
```

```bash
claude plugin install pixel-tv@pixel-tv-cc
```

In the desktop app, where `/plugin` does not run: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `asyrewicze/pixel-tv-cc`, then **Add plugin**.

The 5-hour and 7-day meters fill in after Claude's first reply, and only on a subscription plan.

## Updating

Claude Code doesn't update plugins from third-party marketplaces on its own unless you turn that on. To get the latest version, refresh the marketplace, then update the plugin:

```bash
claude plugin marketplace update pixel-tv-cc
```

```bash
claude plugin update pixel-tv@pixel-tv-cc
```

Then start a new session to load it. If the desktop app's **Update** button is greyed out though a newer version is out, run the same two commands.

To update automatically from then on, run `/plugin` in a terminal session, open the **Marketplaces** tab, select `pixel-tv-cc` and turn on auto-update.

The [changelog](CHANGELOG.md) lists what's new in each version.

## Developing

Run Claude Code with the folder loaded directly:

```bash
claude --plugin-dir /path/to/pixel-tv-cc
```

Tests: `claude plugin test /path/to/pixel-tv-cc`. Validation: `claude plugin validate /path/to/pixel-tv-cc`.

## License

MIT. See [LICENSE](LICENSE).

`hooks/make-colors.js` and `hooks/make-colors.d.ts` are not covered by the MIT license. They're generated helpers from Claude Code's mod-authoring tooling, which turn a few theme colors into the full set the desktop app paints with. The tooling directs mod authors to copy them into a mod unmodified, so they're included exactly as supplied, and they remain subject to the terms Anthropic supplies Claude Code under.
