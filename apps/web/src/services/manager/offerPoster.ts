export interface OfferPosterInput {
  customerName: string;
  projectName: string;
  materialSummary: string;
  priceRp: number;
  validityDays: number;
  brandName?: string;
  imageDataUrl?: string;
}

function escapeXml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function rupiah(value: number): string {
  return `Rp ${Math.max(0, Math.round(Number(value) || 0)).toLocaleString('id-ID')}`;
}

function safeImageDataUrl(value: string | undefined): string | null {
  if (!value || !/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value)) return null;
  return value;
}

export function buildOfferPosterSvg(input: OfferPosterInput): string {
  const brand = escapeXml(input.brandName || 'Froyek');
  const customer = escapeXml(input.customerName);
  const project = escapeXml(input.projectName);
  const material = escapeXml(input.materialSummary);
  const price = escapeXml(rupiah(input.priceRp));
  const validity = escapeXml(`${Math.max(0, Math.round(Number(input.validityDays) || 0))} hari`);
  const image = safeImageDataUrl(input.imageDataUrl);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" viewBox="0 0 800 1000" role="img" aria-label="Poster penawaran ${customer}">
  <rect width="800" height="1000" fill="#f4f5ef"/>
  <rect x="36" y="36" width="728" height="928" rx="34" fill="#123b30"/>
   <path d="M36 650h728v314H36z" fill="#e6efe7"/>
   ${image ? `<image href="${image}" x="540" y="78" width="170" height="170" preserveAspectRatio="xMidYMid slice" clip-path="inset(0 round 18px)"/>` : ''}
  <text x="80" y="118" fill="#b9e8c5" font-family="Arial,sans-serif" font-size="24" font-weight="700">${brand}</text>
  <text x="80" y="220" fill="#fff" font-family="Arial,sans-serif" font-size="48" font-weight="700">Penawaran</text>
  <text x="80" y="278" fill="#d9eee0" font-family="Arial,sans-serif" font-size="30">${project}</text>
  <text x="80" y="382" fill="#b9e8c5" font-family="Arial,sans-serif" font-size="20">UNTUK</text>
  <text x="80" y="430" fill="#fff" font-family="Arial,sans-serif" font-size="34" font-weight="700">${customer}</text>
  <text x="80" y="540" fill="#b9e8c5" font-family="Arial,sans-serif" font-size="20">MATERIAL / LINGKUP</text>
  <text x="80" y="582" fill="#fff" font-family="Arial,sans-serif" font-size="25">${material}</text>
  <text x="80" y="744" fill="#557465" font-family="Arial,sans-serif" font-size="20">TOTAL PENAWARAN</text>
  <text x="80" y="805" fill="#123b30" font-family="Arial,sans-serif" font-size="46" font-weight="700">${price}</text>
  <text x="80" y="870" fill="#557465" font-family="Arial,sans-serif" font-size="22">Berlaku ${validity} sejak diterbitkan</text>
  <text x="80" y="920" fill="#557465" font-family="Arial,sans-serif" font-size="18">Harga mengikuti persetujuan dan data estimasi tersimpan.</text>
</svg>`;
}
