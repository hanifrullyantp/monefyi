import React from 'react';
import { cn } from '../../utils/cn';

interface NeracaScaleProps {
  totalAktiva: number;
  totalPasiva: number;
  className?: string;
}

export const NeracaScale: React.FC<NeracaScaleProps> = ({ totalAktiva, totalPasiva, className }) => {
  const diff = totalAktiva - totalPasiva;
  const maxVal = Math.max(Math.abs(totalAktiva), Math.abs(totalPasiva), 1);
  const pct = diff / maxVal;
  const angle = Math.abs(diff) <= 1 ? 0 : Math.max(-18, Math.min(18, pct * -36));

  return (
    <div className={cn('flex items-center justify-center', className)}>
      <svg width="112" height="48" viewBox="0 0 240 120" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M115 110L120 40L125 110" stroke="#94A3B8" strokeWidth="5" strokeLinecap="round" />
        <rect x="96" y="108" width="48" height="8" rx="4" fill="#64748B" />
        <g style={{ transform: `rotate(${angle}deg)`, transformOrigin: '120px 40px', transition: 'transform 0.7s ease' }}>
          <path d="M40 40H200" stroke="#334155" strokeWidth="5" strokeLinecap="round" />
          <circle cx="120" cy="40" r="5" fill="#1E293B" />
          <g>
            <path d="M40 40L40 70" stroke="#94A3B8" strokeWidth="2.5" />
            <path d="M18 70C18 70 18 88 40 88C62 88 62 70 62 70H18Z" fill="#F59E0B" />
          </g>
          <g>
            <path d="M200 40L200 70" stroke="#94A3B8" strokeWidth="2.5" />
            <path d="M178 70C178 70 178 88 200 88C222 88 222 70 222 70H178Z" fill="#EF4444" />
          </g>
        </g>
      </svg>
    </div>
  );
};
