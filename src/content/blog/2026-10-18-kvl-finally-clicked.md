---
title: "The Week Kirchhoff's Laws Finally Clicked"
description: "Circuit Analysis notes: why KVL and KCL felt abstract until I measured a real circuit."
date: 2026-10-18
draft: false
---

# Kirchhoff's laws, but on a breadboard

For the first few weeks of Circuit Analysis, Kirchhoff's laws were just two equations I could recite:

- **KCL:** the currents into a node add up to zero.
- **KVL:** the voltages around any closed loop add up to zero.

I could solve the textbook problems. I just didn't *feel* them. What fixed that was building the circuit from a homework problem and measuring it.

## The circuit

A 9 V source feeding R1 = 1 kΩ, then splitting into two branches: R2 = 2.2 kΩ and R3 = 4.7 kΩ in parallel.

The parallel pair works out to:

```
R23 = (R2 · R3) / (R2 + R3)
    = (2.2 · 4.7) / (2.2 + 4.7) kΩ
    ≈ 1.50 kΩ
```

So the total current is `9 V / 2.50 kΩ ≈ 3.6 mA`.

## Predicted vs measured

| Quantity | Predicted | Measured |
| --- | --- | --- |
| V across R1 | 3.60 V | 3.58 V |
| V across R2 ∥ R3 | 5.40 V | 5.39 V |
| I through R2 | 2.45 mA | 2.44 mA |
| I through R3 | 1.15 mA | 1.16 mA |

KVL: `3.58 + 5.39 = 8.97 V`, against a battery reading of 8.98 V. KCL: `2.44 + 1.16 = 3.60 mA`, the same as the current through R1.

## Why it clicked

Seeing the numbers close the loop made the laws feel less like rules and more like **bookkeeping**. Energy and charge can't vanish, so every volt and every milliamp has to be accounted for somewhere.

> If your measurements don't add up, the laws aren't wrong. Your probe is in the wrong place, or a resistor isn't the value you think.

That turned out to be literally true: my first R3 reading was way off because I'd grabbed a 47 kΩ resistor. The colour bands for 4.7 kΩ and 47 kΩ differ by a single band.

## What I'm doing differently

I now try to build one homework circuit a week. It takes twenty minutes, and it catches misunderstandings that pages of algebra don't.
