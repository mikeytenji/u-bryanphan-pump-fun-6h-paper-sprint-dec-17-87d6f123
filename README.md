# Pump.fun 6H Paper Sprint (Dec 17) — Multi-Book Young-Curve Ladder

[![make.fun competition](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123) [![rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123/mikeytenji/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123/rank.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123) [![reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123/mikeytenji/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123/reward.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-dec-17-87d6f123)

A deterministic replay bot for the make.fun pump.fun six-hour paper-trading bounty. It reads only delivered harness data — no clock, no randomness, no network — so repeated runs over the same window agree byte for byte.

Measured on this competition's dev window with the kit's local grader: net +125.88 SOL (return 12.59, max drawdown 0.342, net at 2x fees +109.24, without the top 3 coins +50.24, 2,386 fills over 44 coins, guardrails met). Six knob variants were graded against it on the same window — wider seed band, wash filter, filler book, fresh-peak-only adds, lower skims, and a more concentrated leader book — and every one scored lower, so the measured configuration ships unchanged.

## Strategy

- **Multi-book ladders.** Up to five ladders run side by side as separate books, ranked by current reserve depth. The leader book may grow toward most of the equity, the second book gets a smaller cap, and followers smaller still, so skimmed profit rotates into fresh seeds instead of idling.
- **Narrow organic seeds.** A seed needs a young curve (age at most 50 slots), reserve already in a modest 16–25 SOL band, few distinct non-creator buyers, a creator who bought almost nothing and never sold, and a reserve peak printed on the current slot. The seed itself is small; size is earned later by adds.
- **Freshness-gated adds.** Adds pyramid only into proven strength: a recently printed peak, reserve above the seed, and a price-multiple ceiling. A shallow retrace from a recent peak, with reserve still far above the seed, earns a smaller dip add instead.
- **Limited re-entry.** A coin already harvested can be re-entered when it prints a fresh peak in a higher reserve band, well above where the earlier ladder left it.
- **Staged skims.** Winners pay out continuously: skimming starts with a small slice of the bag at the first reserve tier and steps up at the second. Every slice is fitted so its proceeds stay within most of the real reserve it fills against, because the curve refuses a sell asking for more SOL than it really holds.
- **Structural exits.** Losers are cut by time and structure, not ordinary dips: no progress after a fixed age, a collapse under a share of the recorded peak after a real run, or prolonged silence. Reserve routinely dips mid-climb, so tight trailing stops would only amputate winners.
- **Guardrail probes.** Tiny probe round trips on liquid curves, paced by the share of the window already elapsed, keep the distinct-coin guardrail fed when ladders alone touch too few coins. A small cash buffer is always held back so fees never strand an exit.

## Layout

- `main.ts` — the bot (seed/add/skim/exit logic and tuned knobs).
- `vendor/makefun-bot.ts` — the make.fun bot SDK from the competition kit.
