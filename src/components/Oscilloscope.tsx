import { useEffect, useRef } from 'react';
import rough from 'roughjs';

/**
 * Oscilloscope — hand-drawn scope body with real canvas waveform.
 * CH1 labeled, probe wired to U2 TP1. Pauses under prefers-reduced-motion.
 */
export default function Oscilloscope() {
  const svgRef = useRef<SVGSVGElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Draw the scope casing with roughjs
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const style = getComputedStyle(document.documentElement);
    const INK = style.getPropertyValue('--sheet-line').trim() || '#1a1a1a';
    const HACHURE = style.getPropertyValue('--hachure-fill').trim() || 'rgba(0,0,0,0.03)';
    const MUT = style.getPropertyValue('--sheet-muted').trim() || '#5c5c5c';

    const draw = () => {
      svg.innerHTML = '';
      const rc = rough.svg(svg);

      const base = {
        stroke: INK,
        strokeWidth: 2.5,
        roughness: 1.2,
        bowing: 1.5,
        fill: HACHURE,
        fillStyle: 'hachure' as const,
        hachureGap: 5,
        hachureAngle: 45,
      };
      const ln = { stroke: INK, strokeWidth: 2, roughness: 1.0, bowing: 1.0, fill: 'transparent' as const };
      const fine = { stroke: INK, strokeWidth: 1.4, roughness: 0.8, bowing: 0.8, fill: 'rgba(0,0,0,0.04)' as const };

      // Main body
      svg.appendChild(rc.rectangle(20, 30, 340, 190, base));

      // Feet
      svg.appendChild(rc.rectangle(40, 220, 18, 12, base));
      svg.appendChild(rc.rectangle(322, 220, 18, 12, base));

      // Screen bezel
      svg.appendChild(rc.rectangle(38, 50, 180, 100, {
        ...base,
        strokeWidth: 3,
        roughness: 1.5,
        fill: 'rgba(0,0,0,0.04)',
      }));

      // Right-side controls: 3 vertical buttons
      svg.appendChild(rc.rectangle(236, 56, 22, 14, { ...fine, fill: 'rgba(0,0,0,0.08)' }));
      svg.appendChild(rc.rectangle(236, 80, 22, 14, { ...fine, fill: 'rgba(0,0,0,0.08)' }));
      svg.appendChild(rc.rectangle(236, 104, 22, 14, { ...fine, fill: 'rgba(0,0,0,0.08)' }));

      // Knobs (3)
      const drawKnob = (cx: number, cy: number, r: number, angle: number) => {
        svg.appendChild(rc.circle(cx, cy, r * 2, { ...fine, fill: 'rgba(0,0,0,0.05)' }));
        svg.appendChild(rc.circle(cx, cy, r * 1.2, { ...fine, fill: 'rgba(0,0,0,0.1)', roughness: 0.5 }));
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          svg.appendChild(rc.line(
            cx + Math.cos(a) * (r + 2), cy + Math.sin(a) * (r + 2),
            cx + Math.cos(a) * (r + 6), cy + Math.sin(a) * (r + 6),
            { ...ln, strokeWidth: 1 },
          ));
        }
        svg.appendChild(rc.line(cx, cy, cx + Math.cos(angle) * (r - 2), cy + Math.sin(angle) * (r - 2), { ...ln, strokeWidth: 2.5 }));
      };
      drawKnob(278, 68, 12, -Math.PI / 4);
      drawKnob(328, 68, 12, Math.PI / 2);
      drawKnob(303, 112, 12, Math.PI / 6);

      // 3 small channel buttons
      svg.appendChild(rc.rectangle(248, 154, 18, 11, { ...fine, fill: 'rgba(0,0,0,0.1)' }));
      svg.appendChild(rc.rectangle(286, 154, 18, 11, { ...fine, fill: 'rgba(0,0,0,0.1)' }));
      svg.appendChild(rc.rectangle(324, 154, 18, 11, { ...fine, fill: 'rgba(0,0,0,0.1)' }));

      // BNC connectors
      const drawBNC = (cx: number, cy: number) => {
        svg.appendChild(rc.circle(cx, cy, 20, { ...fine, fill: 'rgba(0,0,0,0.05)' }));
        svg.appendChild(rc.circle(cx, cy, 8, { ...fine, fill: 'rgba(0,0,0,0.1)', roughness: 0.5 }));
      };
      drawBNC(257, 190);
      drawBNC(295, 190);
      drawBNC(333, 190);

      // Power button
      svg.appendChild(rc.rectangle(48, 176, 18, 18, { ...fine, fill: 'rgba(0,0,0,0.08)' }));
      svg.appendChild(rc.circle(57, 185, 12, { ...ln, strokeWidth: 1.5, fill: 'transparent' }));
      svg.appendChild(rc.line(57, 185, 57, 179, { ...ln, strokeWidth: 1.5 }));

      // Slider
      svg.appendChild(rc.line(78, 185, 148, 185, { ...ln, strokeWidth: 1.5 }));
      svg.appendChild(rc.rectangle(100, 178, 10, 14, { ...fine, fill: 'rgba(0,0,0,0.15)' }));

      // USB
      svg.appendChild(rc.rectangle(166, 180, 36, 10, { ...fine, fill: 'rgba(0,0,0,0.08)' }));

      // Probe wire (top pin)
      svg.appendChild(rc.line(76, 30, 76, 10, ln));
      svg.appendChild(rc.circle(76, 10, 7, { ...ln, fill: 'transparent', roughness: 0.5 }));

      // Labels via SVG text
      const text = (x: number, y: number, str: string, size = 8, color = MUT, anchor = 'middle') => {
        const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        t.setAttribute('x', String(x));
        t.setAttribute('y', String(y));
        t.setAttribute('text-anchor', anchor);
        t.setAttribute('style', `font-family:"IBM Plex Mono",monospace;font-size:${size}px;fill:${color};letter-spacing:0.04em;`);
        if (color === MUT) t.setAttribute('class', 'tmuted');
        t.textContent = str;
        svg.appendChild(t);
      };

      // Scope model
      text(128, 46, 'OSC-25X', 8, MUT);

      // CH1 sine readout
      text(48, 61, 'CH1: SINE', 7, INK, 'start');

      // Probe net label
      text(76, 4, 'PROBE', 9, INK, 'middle');

      // Button labels
      text(247, 65, 'M1', 7, MUT);
      text(247, 89, 'M2', 7, MUT);
      text(247, 113, 'M3', 7, MUT);

      // Knob labels
      text(274, 50, 'V/DIV', 7, MUT);
      text(326, 50, 'T/DIV', 7, MUT);
      text(305, 134, 'COUPLE', 7, MUT);

      // Channel input labels
      text(257, 170, 'CH1', 7, MUT);
      text(295, 170, 'CH2', 7, MUT);
      text(333, 170, 'CH3', 7, MUT);

      // Bottom row
      text(53, 200, 'PWR', 7, MUT);
      text(113, 200, 'TRIG LVL', 7, MUT);
      text(184, 200, 'USB', 7, MUT);
    };

    draw();
    const onTheme = () => draw();
    window.addEventListener('themechange', onTheme);
    return () => window.removeEventListener('themechange', onTheme);
  }, []);

  // Waveform animation on canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let phase = 0;

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const prefersReducedMotion = mq.matches;

    const setup = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { w: rect.width, h: rect.height };
    };

    let { w, h } = setup();

    const draw = () => {
      ctx.clearRect(0, 0, w, h);

      const style = getComputedStyle(document.documentElement);
      const INK = style.getPropertyValue('--sheet-line').trim() || '#1a1a1a';
      const MUT = style.getPropertyValue('--sheet-muted').trim() || '#5c5c5c';

      // Grid
      ctx.strokeStyle = MUT;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1;
      const cols = 8, rows = 6;
      for (let i = 0; i <= cols; i++) {
        ctx.beginPath();
        ctx.moveTo((i / cols) * w, 0);
        ctx.lineTo((i / cols) * w, h);
        ctx.stroke();
      }
      for (let i = 0; i <= rows; i++) {
        ctx.beginPath();
        ctx.moveTo(0, (i / rows) * h);
        ctx.lineTo(w, (i / rows) * h);
        ctx.stroke();
      }

      // Crosshairs
      ctx.strokeStyle = MUT;
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2);
      ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Waveform
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.beginPath();
      for (let x = 0; x <= w; x++) {
        const angle = (x / w) * Math.PI * 4 + phase;
        const noise = Math.sin(angle * 15) * 1.5;
        const y = h / 2 + Math.sin(angle) * (h / 4) + noise;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      if (!prefersReducedMotion) {
        phase += 0.05;
      }
      animId = requestAnimationFrame(draw);
    };

    draw();

    // Handle resize
    const ro = new ResizeObserver(() => {
      ({ w, h } = setup());
    });
    ro.observe(canvas);

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
    };
  }, []);

  return (
    <div className="relative w-full mx-auto select-none">
      <svg ref={svgRef} viewBox="0 0 380 250" className="w-full h-auto block" preserveAspectRatio="xMidYMid meet" />

      {/* Canvas overlay matching the screen bezel: SVG viewBox 380×250, bezel at (38,50) to (218,150) */}
      <div
        className="absolute overflow-hidden"
        style={{
          left: '10%',
          top: '20%',
          width: '47.4%',
          height: '40%',
        }}
      >
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>
    </div>
  );
}