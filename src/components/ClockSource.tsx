import { useEffect, useRef } from 'react';
import rough from 'roughjs';

/**
 * Clock source: crystal Y1 "8 MHz" + inverter U3A "74HC04" (triangle + bubble).
 * Output net = CLK, drives the FPGA's CLK pin.
 */
export default function ClockSource() {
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

      const ink = {
        stroke: INK,
        strokeWidth: 2,
        roughness: 1.1,
        bowing: 1.1,
        fill: HACHURE,
        fillStyle: 'hachure' as const,
        hachureGap: 5,
        hachureAngle: 45,
      };
      const wireOpts = { stroke: INK, strokeWidth: 1.8, roughness: 0.7, bowing: 0.6, fill: 'transparent' as const };
      const fineOpts = { ...wireOpts, strokeWidth: 1.3, roughness: 0.5 };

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

      // Crystal Y1: rectangle between two terminal plates
      svg.appendChild(rc.rectangle(42, 38, 30, 44, ink)); // crystal body
      svg.appendChild(rc.line(34, 30, 34, 90, wireOpts)); // left plate
      svg.appendChild(rc.line(78, 30, 78, 90, wireOpts)); // right plate

      // Left lead + terminal
      svg.appendChild(rc.line(8, 60, 34, 60, wireOpts));
      svg.appendChild(rc.circle(8, 60, 7, fineOpts));

      // Right lead from crystal to inverter gate
      svg.appendChild(rc.line(78, 60, 108, 60, wireOpts));

      text(57, 24, 'Y1', 'middle', 10, INK);
      text(57, 106, '8 MHz', 'middle', 8, MUT);

      // Inverter U3A: triangle + bubble
      svg.appendChild(rc.linearPath([[108, 36], [108, 84], [148, 60], [108, 36]], {
        ...ink,
        fill: 'rgba(0,0,0,0.02)',
        hachureGap: 3,
      }));
      svg.appendChild(rc.circle(156, 60, 9, { ...fineOpts, fill: 'transparent' })); // bubble
      svg.appendChild(rc.line(162, 60, 198, 60, wireOpts)); // output lead
      svg.appendChild(rc.circle(198, 60, 7, fineOpts)); // CLK terminal

      text(122, 22, 'U3A', 'middle', 10, INK);
      text(122, 96, '74HC04', 'middle', 8, MUT);

      // CLK net label near output terminal (red, power net style)
      text(186, 48, 'CLK', 'middle', 9, INK);
    };

    draw();
    const onTheme = () => draw();
    window.addEventListener('themechange', onTheme);
    return () => window.removeEventListener('themechange', onTheme);
  }, []);

  return (
    <div className="relative w-full h-full mx-auto select-none">
      <svg ref={svgRef} viewBox="0 0 210 120" className="w-full h-auto" preserveAspectRatio="xMidYMid meet" />
    </div>
  );
}