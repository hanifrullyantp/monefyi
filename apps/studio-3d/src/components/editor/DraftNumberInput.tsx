import { useState } from 'react';
import { commitNumberText } from '../../lib/utils';

interface DraftNumberInputProps {
  value: number;
  onCommit: (value: number) => void;
  min: number;
  max: number;
  className?: string;
  disabled?: boolean;
  placeholder?: string;
}

/** Input angka yang membiarkan draf kosong/parsial sampai pengguna selesai mengetik. */
export function DraftNumberInput({ value, onCommit, min, max, className, disabled, placeholder }: DraftNumberInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? String(value);
  const commit = () => {
    if (draft === null) return;
    onCommit(commitNumberText(draft, value, min, max));
    setDraft(null);
  };

  return (
    <input
      type="number"
      className={className}
      min={min}
      max={max}
      value={text}
      placeholder={placeholder}
      disabled={disabled}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') { event.preventDefault(); commit(); event.currentTarget.blur(); }
        if (event.key === 'Escape') { setDraft(null); event.currentTarget.blur(); }
      }}
    />
  );
}
