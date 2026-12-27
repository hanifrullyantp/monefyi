export function promptDimensions(prompt: string, defaultUnit: 'm' | 'cm' | 'mm'): number[] {
  const match = prompt.match(/(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)(?:\s*[x×]\s*(\d+(?:[.,]\d+)?))?\s*(mm|cm|m)?\b/i);
  if (!match) return [];
  const unit = match[4]?.toLowerCase() ?? defaultUnit;
  const scale = unit === 'm' ? 1000 : unit === 'cm' ? 10 : 1;
  return match.slice(1, 4).filter(Boolean).map((part) => Number(part.replace(',', '.')) * scale);
}
