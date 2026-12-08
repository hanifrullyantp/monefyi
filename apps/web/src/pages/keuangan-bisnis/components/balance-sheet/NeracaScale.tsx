import React from 'react';
import { cn } from '../../utils/cn';

interface NeracaScaleProps {
  totalAktiva: number;
  totalPasiva: number;
  className?: string;
}

export const NeracaScale: React.FC<NeracaScaleProps> = ({ totalAktiva, totalPasiva, className }) => {
  // Logic: Calculate tilt angle based on difference
  // Positive angle = Pasiva (Right) is heavier
  // Negative angle = Aktiva (Left) is heavier
  const diff = totalAktiva - totalPasiva;
  const maxVal = Math.max(totalAktiva, totalPasiva, 1);
  const pct = diff / maxVal;
  
  // Clamp rotation between -20 and 20 degrees for visual safety
  const angle = Math.abs(diff) < 1000 ? 0 : Math.max(-20, Math.min(20, pct * -40));

  return (
    <div className={cn("flex flex-col items-center justify-center py-4", className)}>
      <svg width="240" height="120" viewBox="0 0 240 120" fill="none" xmlns="http://www.w3.org/2000/svg" className="drop-shadow-sm">
        {/* Support Pillar (Static) */}
        <path d="M115 110L120 40L125 110" stroke="#94A3B8" strokeWidth="4" strokeLinecap="round" />
        <rect x="100" y="110" width="40" height="6" rx="3" fill="#64748B" />
        
        {/* Rotating Beam Assembly */}
        <g style={{ 
          transform: `rotate(${angle}deg)`, 
          transformOrigin: '120px 40px',
          transition: 'transform 1s cubic-bezier(0.34, 1.56, 0.64, 1)'
        }}>
          {/* Main Beam */}
          <path d="M40 40H200" stroke="#334155" strokeWidth="4" strokeLinecap="round" />
          <circle cx="120" cy="40" r="4" fill="#1E293B" />
          
          {/* Left Pan (Aktiva) */}
          <g>
            <path d="M40 40L40 70" stroke="#94A3B8" strokeWidth="2" />
            <path d="M20 70C20 70 20 85 40 85C60 85 60 70 60 70H20Z" fill="#F59E0B" />
          </g>
          
          {/* Right Pan (Pasiva) */}
          <g>
            <path d="M200 40L200 70" stroke="#94A3B8" strokeWidth="2" />
            <path d="M180 70C180 70 180 85 200 85C220 85 220 70 220 70H180Z" fill="#EF4444" />
          </g>
        </g>
      </svg>
    </div>
  );
};
