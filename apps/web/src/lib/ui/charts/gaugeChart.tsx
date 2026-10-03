// components/Gauge.tsx
"use client";

import React from "react";
import { ResponsiveContainer, PieChart, Pie, Cell } from "recharts";

interface GaugeProps {
  value: number;
  title?: string;
  min?: number;
  max?: number;
  size?: number;
}

export default function Gauge({
  value,
  title = "",
  min = 0,
  max = 100,
  size = 190,
}: GaugeProps) {
  // Clamp value between min and max
  const normalized = Math.min(Math.max(value, min), max);
  const percent = (normalized - min) / (max - min);
  const angle = 180 * (1 - percent);

  const data = [{ value: normalized }, { value: max - normalized }];

  // Center coordinates and radii
  const cx = size / 2;
  const cy = size / 2;
  const innerR = size * 0.35;
  const outerR = size * 0.45;
  const chartHeight = Math.max(190, size + 20);

  // Offsets to position chart within container
  const offsetX = 50;
  const offsetY = 25;
  const titleY = 24;
  
  // Calculate where arrow should pivot: bottom of the gauge arc
  const pivotX = cx + offsetX;
  const pivotY = cy + offsetY + 30; // shift down 20px to the base
  
  // Pre-calculate arrow geometry
  const rad = (angle * Math.PI) / 180;
  const arrowHeadSize = 8; // size of arrow head in px
  const arrowTailLength = innerR * 0.2; // how far back the tail starts
  
  // Unit direction vector for the arrow
  const ux = Math.cos(rad);
  const uy = -Math.sin(rad);
  // Perpendicular vector for head width
  const perpX = -uy;
  const perpY = ux;
  
  // Tip of the arrow
  const tipX = pivotX + ux * innerR;
  const tipY = pivotY + uy * innerR;
  // Base of arrow head, where tail meets head
  const baseX = pivotX + ux * arrowTailLength;
  const baseY = pivotY + uy * arrowTailLength;
  
  // Triangle points for arrow head
  const p1 = `${tipX+6},${tipY}`;
  const p2 = `${baseX + perpX * arrowHeadSize},${baseY + perpY * arrowHeadSize}`;
  const p3 = `${baseX - perpX * arrowHeadSize},${baseY - perpY * arrowHeadSize}`;
  
  const arrowPath = `M${p2} L${p1} L${p3} A${arrowHeadSize} ${arrowHeadSize} 0 0 0 ${p2}`;
  
  const fill = percent > 0.5 ? "var(--color-profit)" : "var(--color-loss)";



  return (
    <div
      role="img"
      aria-label={`${title}: ${normalized.toFixed(2)}`}
      style={{
        width: "100%",
        maxWidth: size + 100,
        minWidth: 0,
        minHeight: chartHeight,
        height: chartHeight,
        margin: "0 auto",
      }}
    >
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <text
            x={cx + offsetX}
            y={titleY}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize={16}
            fill="var(--text-primary)"
          >
            {title}
          </text>
          <Pie
            startAngle={180}
            endAngle={0}
            data={data}
            innerRadius={innerR}
            outerRadius={outerR}
            dataKey="value"
            cx={cx + offsetX}
            cy={cy + offsetY + 20}
          >
            <Cell fill={fill} stroke="none" />
            <Cell fill="var(--panel-border)" stroke="none" />
          </Pie>
          {/* Center value text using native SVG text element */}
          <text
            x={cx + offsetX}
            y={cy + offsetY + 70}
            textAnchor="middle"
            fontSize={18}
            fill="var(--text-primary)"
          >
            {normalized.toFixed(2)}
          </text>
          {/* Needle line */}
          <path d={arrowPath} fill={fill} stroke="none" />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}
