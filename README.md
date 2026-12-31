# NORTHLIGHT CURLING

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/li2254/northlight-curling/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/li2254/northlight-curling/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)


An outdoor curling match under the northern lights, built for [make.fun](https://make.fun).

Open [game/index.html](game/index.html) directly in a modern browser. The entire game runs offline. The opening position drops you into end 3, leading 4–3 with the hammer. Yellow is closest to the button. Try a draw around the guard, or switch to Hit and take the yellow stone out.

For a fresh six-end match, press **R** and confirm with **Enter**, or use **Pause → New Match**. The CPU opens and you throw last.

![Opening position on the alpine sheet](screenshots/aim.jpg)

## Controls

| Action | Pointer and touch | Keyboard |
| --- | --- | --- |
| Aim | Tap near the target or drag on the ice. Release to lock the line. | ← / → |
| Adjust weight | Slide the weight bar or scroll | ↑ / ↓ |
| Guard, draw, hit | Tap a preset under the bar | 1 / 2 / 3 |
| Curl | Turn arrows. Tap the middle bars for straight. | Q / E, 0 for straight |
| Deliver | Deliver | Enter or tap Space |
| Sweep | Hold on the ice or the sweep button | Hold S or Space |
| Skip ahead during CPU play | Toggle 3× speed | F |
| Next end or rematch | Next End or Play Again | Enter |
| Scorecard and pause | Tap the scoreboard or pause icon | P or Escape |
| Difficulty | Level button or pause menu | D |
| Help, sound, new match | Header controls and pause menu | H / M / R |

**Shift** makes arrow-key and wheel changes smaller. In portrait, the house moves to the top, the two side arrows fine-tune the angle, and a magnified view appears while aiming near the house. Changing orientation preserves the match.

The dashed line and target show the unswept path and finish, including rebounds. Sweeping carries the stone farther and reduces curl until contact. The moving dashed ring shows the predicted finish if you stop sweeping now. A cross warns of a removal.

## Match rules

- Each side throws eight stones per end. The team with the hammer goes last. A scoring team gives up the hammer. A blank leaves it unchanged. A tie after six ends leads to extra ends until one team wins.
- A stone touching the outer ring counts as in the house. Only stones closer than the opposing team's best can score. A tie for closest blanks the end. White rings identify the scoring stones at the break.
- On deliveries 1 through 5, removing an opposing free guard, even indirectly, removes the shooter and restores the previous position of every stone. Protected guards have a dashed outline.
- An untouched stone must clear the far hog line completely. Touching a sideline or passing completely beyond the back line takes a stone out.

## Under the hood

Canvas 2D draws the artwork. Web Audio synthesizes the effects. No external fonts, network calls, or runtime packages are needed. The ice and mountains are cached at viewport resolution. A fixed 120 Hz step drives live play, forecasts, and the CPU's simulations. The CPU weighs protection, takeouts, draws, freezes, raises and blank ends against the score and the hammer. Rookie, Club and Pro vary plan selection and execution accuracy.

## Local verification

Use Node 22 with TypeScript support or Node 24. The engine tests and staging script use the standard library.

```sh
node tests/engine.mjs
node main.ts
```

The second command stages a local copy in `dist/` or `MAKEFUN_OUTPUT_DIR` and generates the dossier using the supplied make.fun kit. It does not upload anything.

The optional input and screenshot test uses `@napi-rs/canvas@1.2.1` for native rasterization. Install it outside the game directory. The last argument is an optional destination for the four JPEG captures.

```sh
npm install --prefix /tmp/northlight-test @napi-rs/canvas@1.2.1
NODE_PATH=/tmp/northlight-test/node_modules node tests/play.cjs /tmp/northlight-captures
```

The test runs the inline game, supplies synthetic pointer and key events and advances the simulation clock between actions. See the [validation report](validation/README.md) for the measured results and limitations.

## License

MIT © 2026 li2254. Original work for this entry.
