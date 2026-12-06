import { useEffect, useRef, useState } from 'react';
import rough from 'roughjs';

/**
 * U1 DisplayModule — terminal-style display module.
 * The screen is a real contrasting panel (dark on light paper, light-grey on
 * dark paper) showing a blinking-cursor terminal that types the name in
 * English, erases, types it in Nepali, erases, and loops.
 * All line-work uses the single sheet color (--sheet-line).
 */
const NAMES = ['ANUJ KHATRI', 'अनुज खत्री'];

// Split into grapheme clusters so Devanagari matras type as whole units.
function graphemes(s: string): string[] {
  const Seg = (Intl as any).Segmenter;
  if (Seg) {
    const seg = new Seg(undefined, { granularity: 'grapheme' });
    return Array.from(seg.segment(s), (x: any) => x.segment);
  }
  return Array.from(s);
}

export default function DisplayModule() {
  const svgRef = useRef<SVGSVGElement>(null);
  const [typed, setTyped] = useState('');

  // Static line-work (redrawn on theme change via MutationObserver).
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const draw = () => {
      svg.innerHTML = '';
      const rc = rough.svg(svg);
      const style = getComputedStyle(document.documentElement);
      const INK = style.getPropertyValue('--sheet-line').trim() || '#1a1a1a';
      const MUT = style.getPropertyValue('--sheet-muted').trim() || '#5c5c5c';
      const HACH = style.getPropertyValue('--hachure-fill').trim() || 'rgba(0,0,0,0.03)';
      const SCREEN = style.getPropertyValue('--screen-bg').trim() || '#101418';

      const body = { stroke: INK, strokeWidth: 2.2, roughness: 1.2, bowing: 1.1, fill: HACH, fillStyle: 'hachure' as const, hachureGap: 5, hachureAngle: 45 };
      const wire = { stroke: INK, strokeWidth: 1.6, roughness: 0.8, bowing: 0.7, fill: 'transparent' as const };
      const fine = { stroke: INK, strokeWidth: 1.3, roughness: 0.5, bowing: 0.4, fill: 'transparent' as const };

      const text = (x: number, y: number, str: string, anchor = 'middle', size = 9, color = INK, weight = 'normal') => {
        const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        t.setAttribute('x', String(x)); t.setAttribute('y', String(y));
        t.setAttribute('text-anchor', anchor);
        t.setAttribute('style', `font-family:"IBM Plex Mono",monospace;font-size:${size}px;fill:${color};font-weight:${weight};letter-spacing:0.04em;`);
        if (color === MUT) t.setAttribute('class', 'tmuted');
        t.textContent = str; svg.appendChild(t);
      };

      // Module body
      svg.appendChild(rc.rectangle(60, 40, 400, 130, body));
      // Screen panel (solid contrasting fill, crisp edges = real display)
      const screen = rc.rectangle(100, 58, 320, 94, { stroke: INK, strokeWidth: 1.6, roughness: 0.4, bowing: 0.2, fill: SCREEN, fillStyle: 'solid' });
      screen.setAttribute('data-screen', '');
      svg.appendChild(screen);

      // Pins: 4 per side
      const pinYs = [72, 98, 124, 150];
      const leftNames = ['+5V', 'GND', 'PB0', 'PB1'];
      const rightNames = ['SDA', 'SCL', 'PB2', 'PB3'];
      pinYs.forEach((y, i) => {
        svg.appendChild(rc.line(22, y, 60, y, wire));
        svg.appendChild(rc.circle(22, y, 7, fine));
        svg.appendChild(rc.line(460, y, 498, y, wire));
        svg.appendChild(rc.circle(498, y, 7, fine));
        text(64, y - 5, String(i + 1), 'start', 7, MUT);
        text(456, y - 5, String(i + 5), 'end', 7, MUT);
        text(26, y + 3, leftNames[i], 'start', 7, INK);
        text(494, y + 3, rightNames[i], 'end', 7, INK);
      });

      // Power flag + GND (single color)
      svg.appendChild(rc.line(22, 72, 22, 56, wire));
      svg.appendChild(rc.line(10, 56, 34, 56, wire));
      svg.appendChild(rc.line(16, 51, 28, 51, wire));
      text(22, 44, '+5V', 'middle', 9, INK, 'bold');
      svg.appendChild(rc.line(22, 98, 22, 108, wire));
      svg.appendChild(rc.line(10, 108, 34, 108, wire));
      svg.appendChild(rc.line(15, 113, 29, 113, wire));
      svg.appendChild(rc.line(20, 118, 24, 118, wire));

      // Silkscreen
      text(260, 56, 'U1', 'middle', 11, INK, 'bold');
      text(260, 175, 'TERM-1602 · UART0', 'middle', 8, MUT);
    };

    draw();
    const onTheme = () => draw();
    window.addEventListener('themechange', onTheme);
    return () => window.removeEventListener('themechange', onTheme);
  }, []);

  // Typing / erase loop: EN -> erase -> NE -> erase -> EN ...
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.matches) { setTyped(NAMES[0]); return; }

    let nameIdx = 0;
    let chars = graphemes(NAMES[0]);
    let pos = 0;
    let mode: 'type' | 'hold' | 'erase' | 'gap' = 'type';
    let timer: number;

    const step = () => {
      if (mode === 'type') {
        pos++;
        setTyped(chars.slice(0, pos).join(''));
        if (pos >= chars.length) { mode = 'hold'; timer = window.setTimeout(step, 1600); }
        else timer = window.setTimeout(step, 95);
      } else if (mode === 'hold') {
        mode = 'erase'; timer = window.setTimeout(step, 60);
      } else if (mode === 'erase') {
        pos--;
        setTyped(chars.slice(0, pos).join(''));
        if (pos <= 0) { mode = 'gap'; timer = window.setTimeout(step, 450); }
        else timer = window.setTimeout(step, 45);
      } else {
        nameIdx = (nameIdx + 1) % NAMES.length;
        chars = graphemes(NAMES[nameIdx]);
        pos = 0; mode = 'type'; timer = window.setTimeout(step, 120);
      }
    };
    timer = window.setTimeout(step, 500);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="relative w-full mx-auto select-none">
      <svg ref={svgRef} viewBox="0 0 520 210" className="w-full h-auto block" preserveAspectRatio="xMidYMid meet" />

      {/* Terminal text overlay, aligned to the screen panel (viewBox 100..420 x, 58..152 y) */}
      <div
        className="absolute overflow-hidden font-mono"
        style={{
          left: '19.2%', top: '27.6%', width: '61.6%', height: '44.8%',
          color: 'var(--screen-ink)',
          padding: '6px 10px',
          display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '4px',
        }}
        aria-live="off"
      >
        <div className="flex items-center justify-between" style={{ fontSize: 'clamp(6px,0.7vw,9px)', letterSpacing: '0.14em', opacity: 0.75 }}>
          <span>// SYSTEM ONLINE</span>
          <span>UART0 · 9600</span>
        </div>
        <div style={{ fontSize: 'clamp(11px,1.6vw,22px)', fontWeight: 700, letterSpacing: '0.06em', whiteSpace: 'nowrap', fontFamily: '"IBM Plex Mono","Nirmala UI","Noto Sans Devanagari",monospace' }}>
          <span style={{ opacity: 0.7 }}>&gt;&nbsp;</span>
          <span>{typed}</span>
          <span className="term-cursor" aria-hidden="true" />
        </div>
      </div>

      <style>{`
        .term-cursor {
          display: inline-block;
          width: 0.55em; height: 1.05em;
          margin-left: 2px;
          vertical-align: text-bottom;
          background: currentColor;
          animation: term-blink 1s steps(1) infinite;
        }
        @keyframes term-blink { 0%,49% { opacity: 1; } 50%,100% { opacity: 0; } }
        @media (prefers-reduced-motion: reduce) { .term-cursor { animation: none; } }
      `}</style>
    </div>
  );
}
