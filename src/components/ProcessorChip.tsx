import { useEffect, useRef } from 'react';
import rough from 'roughjs';

/**
 * U2 ProcessorChip — FPGA/DIP package.
 * Notch + pin-1 dot, 5 numbered pins per side, VCC on top, GND + TP1 on bottom.
 * Die window shows portrait as ASCII pixel art (44×29 char).
 */
export default function ProcessorChip() {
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

      const body = {
        stroke: INK,
        strokeWidth: 2.5,
        roughness: 1.4,
        bowing: 1.4,
        fill: HACHURE,
        fillStyle: 'hachure' as const,
        hachureGap: 6,
        hachureAngle: 45,
      };
      const dieFill = HACHURE === 'rgba(0,0,0,0.03)' ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.04)';
      const dieOpts = {
        ...body,
        strokeWidth: 1.4,
        roughness: 0.9,
        fill: dieFill,
      };
      const wireOpts = { stroke: INK, strokeWidth: 2, roughness: 0.8, bowing: 0.8, fill: 'transparent' as const };
      const fineOpts = { ...wireOpts, strokeWidth: 1.4, roughness: 0.5 };
      const powerOpts = { stroke: INK, strokeWidth: 2, roughness: 0.8, bowing: 0.8, fill: 'transparent' as const };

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

      // Package body: x=50..270, y=30..370 (220×340)
      svg.appendChild(rc.rectangle(50, 30, 220, 340, body));

      // Orientation notch (top center semicircle)
      svg.appendChild(rc.arc(160, 30, 36, 20, Math.PI, Math.PI * 2, false, body));

      // Pin-1 dot
      const dotFill = HACHURE === 'rgba(0,0,0,0.03)' ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.1)';
      svg.appendChild(rc.circle(68, 46, 8, { ...fineOpts, fill: dotFill, fillStyle: 'solid' }));

      // Die window
      svg.appendChild(rc.rectangle(68, 82, 184, 248, dieOpts));

      // Side pins: 5 per side
      const pinYs = [92, 152, 212, 272, 332];
      const leftNames = ['SDA', 'SCL', 'CLK', 'RST', 'IO0'];
      const rightNames = ['TX', 'RX', 'DONE', 'IO1', 'IO2'];

      pinYs.forEach((y, i) => {
        // Left pins
        svg.appendChild(rc.line(18, y, 50, y, wireOpts));
        svg.appendChild(rc.circle(18, y, 7, fineOpts));
        text(18, y - 9, String(i + 1), 'middle', 8, MUT);
        text(56, y + 3, leftNames[i], 'start', 9, INK);

        // Right pins
        svg.appendChild(rc.line(270, y, 302, y, wireOpts));
        svg.appendChild(rc.circle(302, y, 7, fineOpts));
        text(302, y - 9, String(i + 6), 'middle', 8, MUT);
        text(264, y + 3, rightNames[i], 'end', 9, INK);
      });

      // Top pin: VCC
      svg.appendChild(rc.line(108, 30, 108, 2, powerOpts));
      svg.appendChild(rc.circle(108, 2, 7, { ...fineOpts, stroke: INK }));
      text(116, 14, 'VCC', 'start', 9, INK);

      // Bottom pins: GND (x=212) and TP1 (x=108)
      svg.appendChild(rc.line(212, 370, 212, 398, powerOpts));
      svg.appendChild(rc.circle(212, 398, 7, { ...fineOpts, stroke: INK }));
      text(224, 392, 'GND', 'start', 9, INK);

      // TP1: scope test point
      svg.appendChild(rc.line(108, 370, 108, 398, wireOpts));
      svg.appendChild(rc.circle(108, 398, 7, fineOpts));
      text(96, 392, 'TP1', 'end', 9, INK);

      // +5V flag on VCC pin
      const vccX = 108, vccY = 2;
      svg.appendChild(rc.line(vccX, vccY, vccX, vccY - 18, powerOpts));
      svg.appendChild(rc.line(vccX - 12, vccY - 18, vccX + 12, vccY - 18, powerOpts));
      svg.appendChild(rc.line(vccX - 6, vccY - 23, vccX + 6, vccY - 23, powerOpts));
      text(vccX, vccY - 30, '+5V', 'middle', 9, INK);

      // GND symbol on bottom GND pin
      const gndX = 212, gndY = 398;
      svg.appendChild(rc.line(gndX, gndY, gndX, gndY + 12, powerOpts));
      svg.appendChild(rc.line(gndX - 12, gndY + 12, gndX + 12, gndY + 12, powerOpts));
      svg.appendChild(rc.line(gndX - 7, gndY + 17, gndX + 7, gndY + 17, powerOpts));
      svg.appendChild(rc.line(gndX - 3, gndY + 22, gndX + 3, gndY + 22, powerOpts));

      // Silkscreen labels
      text(60, 50, 'U2', 'start', 11, INK);
      text(160, 366, 'XC7A35T', 'middle', 10, INK);
      text(160, 380, 'FPGA · ARTIX-7', 'middle', 8, MUT);
    };

    draw();
    const onTheme = () => draw();
    window.addEventListener('themechange', onTheme);
    return () => window.removeEventListener('themechange', onTheme);
  }, []);

  return (
    <div className="relative w-full mx-auto select-none">
      <svg ref={svgRef} viewBox="0 0 320 420" className="w-full h-auto block" preserveAspectRatio="xMidYMid meet" />

      {/* Die window: real portrait */}
      <div
        className="absolute overflow-hidden flex items-center justify-center"
        style={{
          left: '21.3%',
          top: '19.5%',
          width: '57.5%',
          height: '59%',
        }}
      >
        <img
          src="/profilepic.jpg"
          alt="Portrait of Anuj Khatri"
          className="w-full h-full object-cover select-none pointer-events-none"
          style={{ objectPosition: 'top center', filter: 'grayscale(1) contrast(1.12)' }}
        />
      </div>
    </div>
  );
}