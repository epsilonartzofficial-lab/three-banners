// The mark of a spot worth having, for the small map and the map on the briefing table: an eye for the lookout, a cross for the
// repair yard, in the colour of whoever holds it.
export function spotGlyph(ctx, kind, x, z, r, color) {
  ctx.beginPath(); ctx.arc(x, z, r, 0, 6.2832); ctx.fillStyle = '#0b1312'; ctx.fill(); ctx.strokeStyle = color; ctx.lineWidth = r * 0.25; ctx.stroke();
  ctx.beginPath(); ctx.fillStyle = color;
  if (kind === 'view') {
    ctx.moveTo(x - r * 0.68, z); ctx.quadraticCurveTo(x, z - r * 0.85, x + r * 0.68, z); ctx.quadraticCurveTo(x, z + r * 0.85, x - r * 0.68, z); ctx.fill();
    ctx.beginPath(); ctx.fillStyle = '#0b1312'; ctx.arc(x, z, r * 0.2, 0, 6.2832); ctx.fill();
  } else { const a = r * 0.6, b = r * 0.2; ctx.rect(x - a, z - b, a * 2, b * 2); ctx.rect(x - b, z - a, b * 2, a * 2); ctx.fill(); }
}
export const RICH_COLOR = '#f4c04f';
