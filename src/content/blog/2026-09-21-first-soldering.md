---
title: "My First Soldering Kit (and Every Cold Joint I Made)"
description: "A beginner's build log of a 555 LED flasher kit: what went wrong, and the checklist I use now."
date: 2026-09-21
draft: false
---

# My first soldering kit

The kit cost less than a bowl of noodles: a small PCB, a 555 timer, two LEDs, a handful of resistors and capacitors, and a 9 V battery clip. The instructions fit on one side of a sheet. How hard could it be?

It took me three evenings.

## The circuit

It's the classic **555 astable** circuit. The chip charges a capacitor through two resistors and discharges it through one, flipping its output each time. The output drives two LEDs so they blink in turn.

The flash rate comes from the parts values:

```
f ≈ 1.44 / ((R1 + 2·R2) · C)
  = 1.44 / ((1 kΩ + 2 · 47 kΩ) · 10 µF)
  ≈ 1.5 Hz
```

So the LEDs should swap about one and a half times a second.

## What went wrong

### 1. Cold joints

My first joints looked like little grey balls sitting on the pad. They *looked* connected, but the LED only lit when I pressed on the board. That's a cold joint: the solder melted onto the iron, not onto the pad and the lead.

The fix was to **heat the pad and the lead together for a second or two, then feed solder into the joint**, not onto the iron tip.

### 2. A backwards LED

LEDs only work one way round. The longer leg is the anode (+). One of mine went in reversed, so only one side blinked. Desoldering it taught me to love solder wick.

### 3. The wrong capacitor

I mixed up the 10 µF and 100 µF electrolytics. The LEDs blinked, but once every few seconds. Off by a factor of ten, just like the maths says it should be.

## My checklist now

- [x] Sort parts by value *before* starting
- [x] Check LED and electrolytic polarity twice
- [x] Clean the tip on a damp sponge between joints
- [x] Shiny, cone-shaped joint = good; dull ball = redo
- [x] Trim leads after soldering, not before

## Takeaway

The schematic was the easy part. The hard part was the physical skill: steady hands, the right heat, patience. Next up is a kit with surface-mount parts, which I suspect will humble me all over again.
