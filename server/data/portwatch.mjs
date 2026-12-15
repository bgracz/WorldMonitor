export class PortWatchError extends Error {
  constructor(message, retryAfter=0) {
    super(message);
    this.retryAfter=retryAfter;
  }
}

// ArcGIS can return a throttling envelope with HTTP 200.
export function portWatchPage(body) {
  if (Number(body?.error?.code)===429) {
    const details=Array.isArray(body.error.details)?body.error.details.slice(0,4):[];
    const message=[body.error.message,...details].filter(v=>typeof v==='string').map(v=>v.slice(0,500)).join(' ');
    const seconds=Number(message.match(/retry after\s+(\d{1,5})\s*sec/i)?.[1]||60);
    throw new PortWatchError('HTTP 429',Math.max(60_000,seconds*1000));
  }
  if (body?.error) throw new PortWatchError('PortWatch · błąd ArcGIS');
  if (!Array.isArray(body?.features)||body.features.some(row=>!row?.attributes||typeof row.attributes!=='object'||Array.isArray(row.attributes)))
    throw new PortWatchError('PortWatch · nieprawidłowe rekordy');
  return body;
}
