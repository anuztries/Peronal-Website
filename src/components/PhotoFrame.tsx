import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import rough from 'roughjs';

interface PhotoFrameProps {
  children?: ReactNode;
  imgAlt?: string;
}

export default function PhotoFrame({ children, imgAlt = "Profile Photo" }: PhotoFrameProps) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!svgRef.current) return;
    const svg = svgRef.current;
    svg.innerHTML = '';

    const rc = rough.svg(svg);

    // Base options for the IC body
    const options = {
      stroke: '#1a1a1a',
      strokeWidth: 2.5,
      roughness: 1.5,
      bowing: 1.5,
      fill: 'rgba(0, 0, 0, 0.03)',
      fillStyle: 'hachure',
      hachureGap: 6,
      hachureAngle: 45,
    };

    const wireOpts = { stroke: '#1a1a1a', strokeWidth: 2, roughness: 1.0, bowing: 1.0, fill: 'transparent' };

    // 1. Main IC Body (Frame) - 200x220
    // X: 50 to 250, Y: 50 to 270
    svg.appendChild(rc.rectangle(50, 50, 200, 220, options));

    // 2. Inner Photo Bezel - 160x160
    // X: 70 to 230, Y: 70 to 230
    svg.appendChild(rc.rectangle(70, 70, 160, 160, { 
      ...options, 
      strokeWidth: 1.5, 
      roughness: 1.0, 
      fill: 'rgba(0, 0, 0, 0.06)' 
    }));

    // 3. Pin 1 Indicator
    svg.appendChild(rc.circle(65, 65, 8, { ...wireOpts, fill: 'rgba(0,0,0,0.1)', roughness: 0.5 }));

    // 4. Silk-screen Text Box
    // Inner border ends at Y=230. Outer border ends at Y=270.
    // We place it at Y=246 with height 10. 
    // This leaves a 16px gap from the inner border and a 14px gap from the outer border.
    svg.appendChild(rc.rectangle(140, 246, 90, 10, { ...wireOpts, roughness: 0.8, strokeWidth: 1 }));
    
    // 5. PINS & WIRES
    
    // TOP PIN: +5V
    svg.appendChild(rc.line(150, 50, 150, 20, wireOpts));
    svg.appendChild(rc.circle(150, 20, 8, { ...wireOpts, roughness: 0.5 }));

    // LEFT PIN: DATA
    svg.appendChild(rc.line(50, 90, 20, 90, wireOpts));
    svg.appendChild(rc.circle(20, 90, 8, { ...wireOpts, roughness: 0.5 }));

    // BOTTOM PIN: SCOPE
    svg.appendChild(rc.line(150, 270, 150, 300, wireOpts));
    svg.appendChild(rc.circle(150, 300, 8, { ...wireOpts, roughness: 0.5 }));

    // DUMMY PINS (GND & CLK)
    svg.appendChild(rc.line(200, 50, 200, 20, wireOpts));
    svg.appendChild(rc.circle(200, 20, 8, { ...wireOpts, roughness: 0.5 }));
    
    svg.appendChild(rc.line(50, 240, 20, 240, wireOpts));
    svg.appendChild(rc.circle(20, 240, 8, { ...wireOpts, roughness: 0.5 }));

  }, []);

    return (
    // Changed max-w-[350px] to max-w-[220px]
    <div className="relative w-full h-full aspect-[15/16] mx-auto select-none">
      <svg ref={svgRef} viewBox="0 0 300 320" className="absolute inset-0 w-full h-full" />
      
      <div className="absolute overflow-hidden border border-gray-300/30"
           style={{ left: '23.33%', top: '21.875%', width: '53.33%', height: '50%' }}>
        {children ? children : (
          <div className="w-full h-full bg-gray-100 flex items-center justify-center font-mono text-gray-400 text-xs">
            [ IMG ]
          </div>
        )}
      </div>

      <div className="absolute flex items-center justify-center"
           style={{ left: '46.67%', top: '76.87%', width: '30%', height: '3.1%' }}>
        {/* Reduced text size */}
        <span className="font-mono text-[7px] text-gray-500 tracking-widest">
          MCU_V1
        </span>
      </div>

      {/* Reduced all label text sizes to text-[8px] */}
      <span className="absolute left-1/2 -translate-x-1/2 top-[1%] font-mono text-[8px] font-bold text-gray-600 tracking-tight">
        +5V
      </span>
      <span className="absolute left-0 top-[26%] font-mono text-[8px] font-bold text-gray-600 tracking-tight" style={{ transform: 'translateX(-15%)' }}>
        DATA
      </span>
      <span className="absolute left-1/2 -translate-x-1/2 bottom-[2%] font-mono text-[8px] font-bold text-gray-600 tracking-tight">
        SCOPE
      </span>
      <span className="absolute right-[25%] top-[1%] font-mono text-[8px] font-bold text-gray-400 tracking-tight">
        GND
      </span>
      <span className="absolute left-0 top-[73%] font-mono text-[8px] font-bold text-gray-400 tracking-tight" style={{ transform: 'translateX(-25%)' }}>
        CLK
      </span>
    </div>
  );
}