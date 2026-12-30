// render-sheet.js — drawing the rink from above, broadcast style.
// The sheet fills the width of the 1280×720 stage: header scorebug on
// top, ice in the middle, controls and commentary below. Everything is
// canvas vector drawing — house rings, pebble texture, brush trails,
// sweepers with brooms — so the game needs no image assets at all.

import { SHEET } from './stone-physics.js';
import { createSeededRandom } from './engine-foundation.js';

export const VIEW = { width: 1280, height: 720 };
export const SHEET_RECT = { x: 36, y: 92, width: 1208, height: 402 };
const SCALE = SHEET_RECT.width / 25.5;

export function worldToScreen(wx, wy) {
  return {
    x: SHEET_RECT.x + wx * SCALE,
    y: SHEET_RECT.y + SHEET_RECT.height / 2 + wy * SCALE,
  };
}

export function screenToWorld(sx, sy) {
  return {
    x: (sx - SHEET_RECT.x) / SCALE,
    y: (sy - SHEET_RECT.y - SHEET_RECT.height / 2) / SCALE,
  };
}

export const stonePixelRadius = () => SHEET.stoneRadius * SCALE;

// Deterministic pebble speckle, generated once — the ice texture is the
// same every frame, like real pebbled ice.
const PEBBLES = (() => {
  const random = createSeededRandom(20261228);
  return Array.from({ length: 900 }, () => ({
    x: random() * 25.5,
    y: (random() * 2 - 1) * SHEET.halfWidth,
    r: 0.6 + random() * 1.5,
    a: 0.04 + random() * 0.1,
  }));
})();

export function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawPanel(ctx, x, y, w, h, fill = 'rgba(10,24,38,0.88)') {
  roundRectPath(ctx, x, y, w, h, 14);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = 'rgba(148,197,255,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

export function drawButton(ctx, button, hovered) {
  const { x, y, w, h, label, sublabel, colour, disabled } = button;
  roundRectPath(ctx, x, y, w, h, 10);
  ctx.fillStyle = disabled ? '#334155'
    : colour || (hovered ? '#1d6fb8' : '#14344f');
  ctx.fill();
  ctx.strokeStyle = hovered && !disabled ? '#bfe3ff' : 'rgba(148,197,255,0.45)';
  ctx.lineWidth = hovered ? 2.5 : 1.5;
  ctx.stroke();
  ctx.fillStyle = disabled ? '#94a3b8' : '#f4faff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${sublabel ? 19 : 20}px system-ui, sans-serif`;
  ctx.fillText(label, x + w / 2, y + h / 2 - (sublabel ? 11 : 0));
  if (sublabel) {
    ctx.font = '500 13px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(226,242,255,0.85)';
    ctx.fillText(sublabel, x + w / 2, y + h / 2 + 15);
  }
}

function drawHouseRings(ctx) {
  const tee = worldToScreen(SHEET.teeX, SHEET.teeY);
  const rings = [
    [SHEET.houseRadius, '#1d6fb8'],
    [SHEET.houseRadius * 0.66, '#f8fafc'],
    [SHEET.houseRadius * 0.34, '#c1121f'],
    [0.16, '#f8fafc'],
  ];
  for (const [radius, colour] of rings) {
    ctx.beginPath();
    ctx.arc(tee.x, tee.y, radius * SCALE, 0, Math.PI * 2);
    ctx.fillStyle = colour;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(tee.x, tee.y, SHEET.houseRadius * SCALE, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(15,40,60,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** The full sheet: boards, ice, lines, house, venue branding. */
export function drawSheet(ctx, venue) {
  // Arena surround
  ctx.fillStyle = '#0b1c2c';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const gradient = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  gradient.addColorStop(0, '#10293f');
  gradient.addColorStop(1, '#081826');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  // Boards with rink advertising
  roundRectPath(ctx, SHEET_RECT.x - 14, SHEET_RECT.y - 14,
    SHEET_RECT.width + 28, SHEET_RECT.height + 28, 18);
  ctx.fillStyle = venue.boards;
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const ads = ['HOUSE OF STONE', venue.name.toUpperCase(), 'GRANITE & ICE', venue.city.toUpperCase()];
  ads.forEach((text, i) => {
    ctx.fillText(text, SHEET_RECT.x + 150 + i * 300, SHEET_RECT.y - 7 + 0);
  });

  // Ice
  const ice = ctx.createLinearGradient(SHEET_RECT.x, 0, SHEET_RECT.x + SHEET_RECT.width, 0);
  ice.addColorStop(0, venue.sheetTint);
  ice.addColorStop(0.55, '#ffffff');
  ice.addColorStop(1, venue.sheetTint);
  ctx.fillStyle = ice;
  ctx.fillRect(SHEET_RECT.x, SHEET_RECT.y, SHEET_RECT.width, SHEET_RECT.height);

  // Pebble texture
  for (const p of PEBBLES) {
    const s = worldToScreen(p.x, p.y);
    ctx.beginPath();
    ctx.arc(s.x, s.y, p.r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(90,140,180,${p.a})`;
    ctx.fill();
  }

  // Free-guard zone tint between far hog line and house
  const fgzA = worldToScreen(SHEET.farHogX, -SHEET.halfWidth);
  const fgzB = worldToScreen(SHEET.teeX, SHEET.halfWidth);
  ctx.fillStyle = 'rgba(244,180,0,0.07)';
  ctx.fillRect(fgzA.x, fgzA.y, fgzB.x - fgzA.x, fgzB.y - fgzA.y);

  drawHouseRings(ctx);

  const line = (wx, colour, width, dash = []) => {
    const top = worldToScreen(wx, -SHEET.halfWidth);
    const bottom = worldToScreen(wx, SHEET.halfWidth);
    ctx.beginPath();
    ctx.setLineDash(dash);
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(bottom.x, bottom.y);
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.setLineDash([]);
  };
  line(SHEET.nearHogX, 'rgba(193,18,31,0.75)', 5);
  line(SHEET.farHogX, 'rgba(193,18,31,0.9)', 6);
  line(SHEET.teeX, 'rgba(20,52,79,0.35)', 2);
  line(SHEET.backLineX, 'rgba(20,52,79,0.55)', 3);

  // Centre line
  const c1 = worldToScreen(0.4, 0);
  const c2 = worldToScreen(25.1, 0);
  ctx.beginPath();
  ctx.setLineDash([10, 8]);
  ctx.moveTo(c1.x, c1.y);
  ctx.lineTo(c2.x, c2.y);
  ctx.strokeStyle = 'rgba(29,111,184,0.3)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.setLineDash([]);

  // Hack
  const hack = worldToScreen(SHEET.hackX, 0);
  ctx.fillStyle = '#334155';
  roundRectPath(ctx, hack.x - 16, hack.y - 20, 12, 40, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(20,52,79,0.65)';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillText('HACK', hack.x, hack.y + 38);
  const hog = worldToScreen(SHEET.farHogX, -SHEET.halfWidth);
  ctx.fillText('HOG LINE', hog.x, hog.y + 16);
  const fgzLabel = worldToScreen((SHEET.farHogX + SHEET.teeX) / 2, SHEET.halfWidth);
  ctx.fillStyle = 'rgba(146,104,0,0.8)';
  ctx.fillText('FREE-GUARD ZONE', fgzLabel.x, fgzLabel.y - 14);
}

/** Fading brush marks left where sweepers have polished the ice. */
export function drawBrushTrail(ctx, trail) {
  for (const mark of trail) {
    const s = worldToScreen(mark.x, mark.y);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(mark.angle);
    ctx.fillStyle = `rgba(125,190,235,${0.34 * mark.alpha})`;
    roundRectPath(ctx, -16, -7, 32, 14, 7);
    ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${0.5 * mark.alpha})`;
    for (let i = -2; i <= 2; i++) ctx.fillRect(-14, i * 3 - 1, 28, 1.6);
    ctx.restore();
  }
}

/** One granite stone with coloured handle; counting stones get a ring. */
export function drawStone(ctx, stone, team, options = {}) {
  if (stone.removed) return;
  const s = worldToScreen(stone.x, stone.y);
  const r = stonePixelRadius();
  // Shadow
  ctx.beginPath();
  ctx.ellipse(s.x + 3, s.y + 5, r, r * 0.82, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15,40,60,0.28)';
  ctx.fill();
  // Granite body
  const body = ctx.createRadialGradient(s.x - r * 0.35, s.y - r * 0.4, r * 0.2, s.x, s.y, r);
  body.addColorStop(0, '#f1f5f9');
  body.addColorStop(0.65, '#c3cedb');
  body.addColorStop(1, '#7d8ea3');
  ctx.beginPath();
  ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = 'rgba(51,65,85,0.7)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Running band
  ctx.beginPath();
  ctx.arc(s.x, s.y, r * 0.78, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(100,116,139,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Handle in team colours, rotating with the stone's turn: a coloured
  // cap, two posts and the grip bar across the top.
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(stone.angle);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.5, 0, Math.PI * 2);
  ctx.fillStyle = team.primary;
  ctx.fill();
  ctx.strokeStyle = team.secondary;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.fillStyle = 'rgba(15,23,42,0.55)';
  ctx.fillRect(-r * 0.52, -r * 0.1, r * 0.16, r * 0.2);
  ctx.fillRect(r * 0.36, -r * 0.1, r * 0.16, r * 0.2);
  roundRectPath(ctx, -r * 0.66, -r * 0.2, r * 1.32, r * 0.4, r * 0.2);
  ctx.fillStyle = team.primary;
  ctx.fill();
  ctx.strokeStyle = 'rgba(15,23,42,0.5)';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  roundRectPath(ctx, -r * 0.66, -r * 0.2, r * 1.32, r * 0.16, r * 0.08);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fill();
  ctx.restore();

  if (options.counting) {
    ctx.beginPath();
    ctx.arc(s.x, s.y, r + 6 + Math.sin(options.time * 4) * 1.5, 0, Math.PI * 2);
    ctx.strokeStyle = '#f4b400';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  if (options.shotRock) {
    ctx.fillStyle = '#92400e';
    ctx.font = '800 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SHOT', s.x, s.y - r - 12);
  }
}

/**
 * Two sweepers skating beside the sliding stone, brooms working.
 * Top-down figures: coloured jacket, head, broom sweeping side to side
 * in front of the stone when sweeping is active.
 */
export function drawSweepers(ctx, stone, team, sweeping, time) {
  if (stone.removed) return;
  const speed = Math.hypot(stone.vx, stone.vy);
  if (speed <= 0) return;
  const dirX = stone.vx / speed;
  const dirY = stone.vy / speed;
  const perpX = -dirY;
  const perpY = dirX;
  for (const side of [-1, 1]) {
    const wx = stone.x + dirX * 0.55 + perpX * side * 0.62;
    const wy = stone.y + dirY * 0.55 + perpY * side * 0.62;
    const s = worldToScreen(wx, wy);
    const brushSwing = sweeping ? Math.sin(time * 22 + side) * 12 : side * 4;
    const brushX = s.x + dirX * 26 + perpX * brushSwing;
    const brushY = s.y + dirY * 26 + perpY * brushSwing;
    // Broom shaft + brush head on the ice ahead of the stone
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(brushX, brushY);
    ctx.strokeStyle = '#8d6e63';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.save();
    ctx.translate(brushX, brushY);
    ctx.rotate(Math.atan2(dirY, dirX));
    roundRectPath(ctx, -5, -15, 10, 30, 4);
    ctx.fillStyle = team.secondary;
    ctx.fill();
    ctx.strokeStyle = 'rgba(15,23,42,0.5)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
    // Jacket and head
    ctx.beginPath();
    ctx.ellipse(s.x, s.y, 13, 10, Math.atan2(dirY, dirX), 0, Math.PI * 2);
    ctx.fillStyle = team.primary;
    ctx.fill();
    ctx.strokeStyle = 'rgba(15,23,42,0.45)';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(s.x - dirX * 4, s.y - dirY * 4, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = '#f2c9a0';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(s.x - dirX * 4, s.y - dirY * 4, 6.5, Math.PI, Math.PI * 2);
    ctx.fillStyle = team.secondary;
    ctx.fill();
  }
}

/** The skip standing in the house, broom down as the target. */
export function drawSkipInHouse(ctx, team, time) {
  const s = worldToScreen(23.9, -2.75);
  ctx.beginPath();
  ctx.moveTo(s.x, s.y);
  ctx.lineTo(s.x - 34, s.y + 30 + Math.sin(time * 2) * 2);
  ctx.strokeStyle = '#8d6e63';
  ctx.lineWidth = 3.5;
  ctx.stroke();
  ctx.save();
  ctx.translate(s.x - 38, s.y + 34);
  roundRectPath(ctx, -5, -14, 10, 28, 4);
  ctx.fillStyle = team.secondary;
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.ellipse(s.x, s.y, 13, 10, 0.4, 0, Math.PI * 2);
  ctx.fillStyle = team.primary;
  ctx.fill();
  ctx.strokeStyle = 'rgba(15,23,42,0.45)';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(s.x - 3, s.y - 3, 6.5, 0, Math.PI * 2);
  ctx.fillStyle = '#f2c9a0';
  ctx.fill();
}

/** Dotted prediction of the shot about to be played. */
export function drawPredictionPath(ctx, path) {
  ctx.fillStyle = 'rgba(20,52,79,0.75)';
  path.forEach((point, i) => {
    if (i % 2 === 1) return;
    const s = worldToScreen(point.x, point.y);
    ctx.beginPath();
    ctx.arc(s.x, s.y, i === path.length - 1 ? 6 : 3.4, 0, Math.PI * 2);
    ctx.fill();
  });
  if (path.length) {
    const end = worldToScreen(path[path.length - 1].x, path[path.length - 1].y);
    ctx.beginPath();
    ctx.arc(end.x, end.y, stonePixelRadius(), 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(20,52,79,0.65)';
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/** Aim broom marker where the skip is calling the line. */
export function drawAimMarker(ctx, worldPoint, colour) {
  const s = worldToScreen(worldPoint.x, worldPoint.y);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(s.x - 13, s.y);
  ctx.lineTo(s.x + 13, s.y);
  ctx.moveTo(s.x, s.y - 13);
  ctx.lineTo(s.x, s.y + 13);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(s.x, s.y, 8, 0, Math.PI * 2);
  ctx.stroke();
}
