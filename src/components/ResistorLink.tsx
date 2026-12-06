import { useEffect, useRef } from 'react';
import rough from 'roughjs';

interface ResistorLinkProps {
  href: string;
  label: string;
  value?: string;
  pin1?: string;
  pin2?: string;
}

/**
 * R1–R8 — Rectangular IEC resistor blocks used as page nav and social links.
 * Label centered inside the body. Ω value above the body. Net labels clear
 * of terminal circles. No zigzag — pure rectangle.
 */
export default function ResistorLink({
  href,
  label,
  value = '10kΩ',
  pin1 = 'P1',
  pin2 = 'P2',
}: ResistorLinkProps) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const style = getComputedStyle(document.documentElement);
    const INK = style.getPropertyValue('--sheet-line').trim() || '#1a1a1a';
    const MUT = style.getPropertyValue('--sheet-muted').trim() || '#5c5c5c';
    const HACHURE = style.getPropertyValue('--hachure-fill').trim() || 'rgba(0,0,0,0.03)';

    const draw = () => {
      svg.innerHTML = '';
      const rc = rough.svg(svg);

      const bodyOpts = {
        stroke: INK,
        strokeWidth: 2.2,
        roughness: 1.0,
        bowing: 1.0,
        fill: HACHURE,
        fillStyle: 'hachure' as const,
        hachureGap: 5,
        hachureAngle: 45,
      };
      const wireOpts = { stroke: INK, strokeWidth: 1.6, roughness: 0.6, bowing: 0.6, fill: 'transparent' as const };
      const powerOpts = { stroke: INK, strokeWidth: 1.8, roughness: 0.6, bowing: 0.6, fill: 'transparent' as const };
      const fineOpts = { stroke: INK, strokeWidth: 1.3, roughness: 0.5, bowing: 0.4, fill: 'transparent' as const };

      const text = (x: number, y: number, str: string, anchor = 'middle', size = 9, color = INK) => {
        const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        t.setAttribute('x', String(x));
        t.setAttribute('y', String(y));
        t.setAttribute('text-anchor', anchor);
        t.setAttribute('style', `font-family:"IBM Plex Mono",monospace;font-size:${size}px;fill:${color};letter-spacing:0.04em;`);
        if (color === MUT) t.setAttribute('class', 'tmuted');
        t.textContent = str;
        svg.appendChild(t);
      };

      // Body: x=24..176, y=24..66 (152×42) — tall enough for label inside
      svg.appendChild(rc.rectangle(24, 24, 152, 42, bodyOpts));

      // Leads
      const isGndPin = pin1 === 'GND' || pin2 === 'GND';
      const leftOpts = (pin1 === 'GND' || pin1 === '+5V') ? powerOpts : wireOpts;
      const rightOpts = (pin2 === 'GND' || pin2 === '+5V') ? powerOpts : wireOpts;

      svg.appendChild(rc.line(4, 44, 24, 44, leftOpts));
      svg.appendChild(rc.line(176, 44, 196, 44, rightOpts));

      // Terminal circles
      svg.appendChild(rc.circle(4, 44, 7, pin1 === 'GND' || pin1 === '+5V' ? { ...fineOpts, stroke: INK } : fineOpts));
      svg.appendChild(rc.circle(196, 44, 7, pin2 === 'GND' || pin2 === '+5V' ? { ...fineOpts, stroke: INK } : fineOpts));

      // Net labels: pin1 above left terminal, clear of circle
      const pin1Color = (pin1 === 'GND' || pin1 === '+5V') ? INK : INK;
      text(4, 30, pin1, 'middle', 8, pin1Color);

      // Net label: pin2 above right terminal
      const pin2Color = (pin2 === 'GND' || pin2 === '+5V') ? INK : INK;
      text(196, 30, pin2, 'middle', 8, pin2Color);

      // Ω value: above the body
      text(100, 16, value, 'middle', 8, MUT);
    };

    draw();
    const onTheme = () => draw();
    window.addEventListener('themechange', onTheme);
    return () => window.removeEventListener('themechange', onTheme);
  }, [href, label, value, pin1, pin2]);

  return (
    <a
      href={href}
      class="group relative flex items-center justify-center select-none w-full max-w-[200px] sheet-link"
      style={{ transition: 'transform 0.15s ease' }}
      {...(href.startsWith('http') || href.endsWith('.pdf') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
    >
      <svg ref={svgRef} viewBox="0 0 200 100" className="w-full h-auto" />

      {/* Label centered inside the resistor body (y range: 24%–66% of 100px viewBox = 24–66) */}
      <span
        className="absolute inset-x-[12%] font-mono font-bold uppercase text-center pointer-events-none whitespace-nowrap select-none"
        style={{
          top: '24%',
          height: '42%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 'clamp(9px, 0.9vw, 11px)',
          letterSpacing: '0.12em',
          color: 'var(--sheet-line)',
          transition: 'color 0.15s ease',
        }}
      >
        {label}
      </span>
    </a>
  );
}