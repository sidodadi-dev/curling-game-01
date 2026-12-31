// render-sheet.js — drawing the rink from above, broadcast style.
// The sheet sits left of a right-hand rail that carries the House Cam
// (a zoomed inset of the house, always on during play) and the tactical
// HUD panel. Header scorebug on top, ice in the middle, controls and
// commentary below. Everything is canvas vector drawing — house rings,
// pebble texture, brush trails, sweepers with brooms — so the game
// needs no image assets at all. The static ice layer (pebbles, frost,
// scratches, sheen) is pre-rendered once per venue so the texture can
// be dense without costing frames.

import { SHEET } from './stone-physics.js';
import { createSeededRandom } from './engine-foundation.js';

export const VIEW = { width: 1280, height: 720 };
export const SHEET_RECT = { x: 36, y: 92, width: 852, height: 402 };
export const HOUSE_CAM_RECT = { x: 916, y: 84, w: 328, h: 302 };
export const TACTICAL_RECT = { x: 916, y: 396, w: 328, h: 98 };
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
// same every frame, like real pebbled ice. Dense enough to read as
// pebble at screenshot size, with a few larger frost grains mixed in.
const PEBBLES = (() => {
  const random = createSeededRandom(20261228);
  return Array.from({ length: 3400 }, () => ({
    x: random() * 25.5,
    y: (random() * 2 - 1) * (SHEET.halfWidth + 1.4),
    r: 0.5 + random() * 1.6,
    a: 0.05 + random() * 0.13,
    bright: random() > 0.72,
  }));
})();

const FROST_PATCHES = (() => {
  const random = createSeededRandom(112358);
  return Array.from({ length: 26 }, () => ({
    x: random() * 25.5,
    y: (random() * 2 - 1) * SHEET.halfWidth,
    rx: 30 + random() * 90,
    ry: 10 + random() * 26,
    a: 0.03 + random() * 0.05,
  }));
})();

const SCRATCHES = (() => {
  const random = createSeededRandom(998877);
  return Array.from({ length: 90 }, () => ({
    x: random() * 25.5,
    y: (random() * 2 - 1) * SHEET.halfWidth,
    len: 14 + random() * 60,
    angle: (random() - 0.5) * 0.22,
    a: 0.05 + random() * 0.1,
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

/** Small white pill label with navy text, centred on (x, y). */
function drawLabelPill(ctx, label, x, y, colour = '#14344f') {
  ctx.font = '800 11px system-ui, sans-serif';
  const w = ctx.measureText(label).width + 14;
  roundRectPath(ctx, x - w / 2, y - 9, w, 18, 9);
  ctx.fillStyle = 'rgba(248,252,255,0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,52,79,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = colour;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + 0.5);
}

function drawHouseRingsAt(ctx, cx, cy, scale) {
  const rings = [
    [SHEET.houseRadius, '#1d6fb8'],
    [SHEET.houseRadius * 0.66, '#f8fafc'],
    [SHEET.houseRadius * 0.34, '#c1121f'],
    [0.16, '#f8fafc'],
  ];
  // Soft shadow under the painted house so the rings sit on the ice.
  ctx.beginPath();
  ctx.arc(cx + 3, cy + 5, SHEET.houseRadius * scale, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15,40,60,0.18)';
  ctx.fill();
  for (const [radius, colour] of rings) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius * scale, 0, Math.PI * 2);
    ctx.fillStyle = colour;
    ctx.fill();
    // Crisp painted edge on every ring, not just the outside.
    ctx.strokeStyle = 'rgba(15,40,60,0.45)';
    ctx.lineWidth = Math.max(1.2, scale * 0.045);
    ctx.stroke();
  }
  // Button crosshair.
  ctx.strokeStyle = 'rgba(20,52,79,0.65)';
  ctx.lineWidth = 1.6;
  const arm = 0.22 * scale;
  ctx.beginPath();
  ctx.moveTo(cx - arm, cy); ctx.lineTo(cx + arm, cy);
  ctx.moveTo(cx, cy - arm); ctx.lineTo(cx, cy + arm);
  ctx.stroke();
}

/**
 * The static ice surface for one venue, pre-rendered: base tint with a
 * brighter playing lane, darker surround outside the sidelines, pebble
 * texture, frost patches, skate scratches and diagonal sheen bands
 * like arena lights reflecting off the sheet.
 */
let iceCache = { key: null, canvas: null };
function iceLayer(venue) {
  const key = `${venue.id}:${venue.sheetTint}`;
  if (iceCache.key === key) return iceCache.canvas;
  const canvas = document.createElement('canvas');
  canvas.width = SHEET_RECT.width;
  canvas.height = SHEET_RECT.height;
  const c = canvas.getContext('2d');
  const local = (wx, wy) => ({
    x: wx * SCALE,
    y: SHEET_RECT.height / 2 + wy * SCALE,
  });

  const base = c.createLinearGradient(0, 0, SHEET_RECT.width, 0);
  base.addColorStop(0, venue.sheetTint);
  base.addColorStop(0.55, '#ffffff');
  base.addColorStop(1, venue.sheetTint);
  c.fillStyle = base;
  c.fillRect(0, 0, SHEET_RECT.width, SHEET_RECT.height);

  // Surround outside the sidelines reads darker, so the playing width
  // is obvious even though the ice slab is taller than the sheet.
  const topSide = local(0, -SHEET.halfWidth).y;
  const bottomSide = local(0, SHEET.halfWidth).y;
  c.fillStyle = 'rgba(70,110,145,0.28)';
  c.fillRect(0, 0, SHEET_RECT.width, topSide);
  c.fillRect(0, bottomSide, SHEET_RECT.width, SHEET_RECT.height - bottomSide);

  // Sheen: two broad diagonal light bands.
  c.save();
  c.translate(SHEET_RECT.width / 2, SHEET_RECT.height / 2);
  c.rotate(-0.32);
  for (const [offset, alpha] of [[-260, 0.10], [60, 0.13], [330, 0.08]]) {
    const band = c.createLinearGradient(offset - 90, 0, offset + 90, 0);
    band.addColorStop(0, 'rgba(255,255,255,0)');
    band.addColorStop(0.5, `rgba(255,255,255,${alpha})`);
    band.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = band;
    c.fillRect(offset - 90, -SHEET_RECT.height, 180, SHEET_RECT.height * 2);
  }
  c.restore();

  for (const patch of FROST_PATCHES) {
    const s = local(patch.x, patch.y);
    c.beginPath();
    c.ellipse(s.x, s.y, patch.rx, patch.ry, 0, 0, Math.PI * 2);
    c.fillStyle = `rgba(190,220,245,${patch.a})`;
    c.fill();
  }
  for (const p of PEBBLES) {
    const s = local(p.x, p.y);
    c.beginPath();
    c.arc(s.x, s.y, p.r, 0, Math.PI * 2);
    c.fillStyle = p.bright
      ? `rgba(255,255,255,${p.a + 0.08})`
      : `rgba(80,130,175,${p.a})`;
    c.fill();
  }
  c.lineCap = 'round';
  for (const scratch of SCRATCHES) {
    const s = local(scratch.x, scratch.y);
    c.beginPath();
    c.moveTo(s.x, s.y);
    c.lineTo(s.x + Math.cos(scratch.angle) * scratch.len,
      s.y + Math.sin(scratch.angle) * scratch.len);
    c.strokeStyle = `rgba(120,165,205,${scratch.a})`;
    c.lineWidth = 1;
    c.stroke();
  }

  iceCache = { key, canvas };
  return canvas;
}

/** The full sheet: boards, ice, lines, house, venue branding, labels. */
export function drawSheet(ctx, venue) {
  // Arena surround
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
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = '800 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const ads = ['HOUSE OF STONE', venue.name.toUpperCase(), 'GRANITE & ICE'];
  ads.forEach((text, i) => {
    ctx.fillText(text, SHEET_RECT.x + 150 + i * 285, SHEET_RECT.y - 7);
  });

  // Ice (pre-rendered texture layer)
  ctx.drawImage(iceLayer(venue), SHEET_RECT.x, SHEET_RECT.y);

  const topSide = worldToScreen(0, -SHEET.halfWidth).y;
  const bottomSide = worldToScreen(0, SHEET.halfWidth).y;

  // Free-guard zone: amber wash with hatch and a dashed border between
  // the far hog line and the tee, so the protected area reads at once.
  const fgzA = worldToScreen(SHEET.farHogX, -SHEET.halfWidth);
  const fgzB = worldToScreen(SHEET.teeX, SHEET.halfWidth);
  ctx.save();
  ctx.beginPath();
  ctx.rect(fgzA.x, fgzA.y, fgzB.x - fgzA.x, fgzB.y - fgzA.y);
  ctx.clip();
  ctx.fillStyle = 'rgba(244,180,0,0.15)';
  ctx.fillRect(fgzA.x, fgzA.y, fgzB.x - fgzA.x, fgzB.y - fgzA.y);
  ctx.strokeStyle = 'rgba(217,150,0,0.20)';
  ctx.lineWidth = 5;
  for (let hx = fgzA.x - 300; hx < fgzB.x; hx += 26) {
    ctx.beginPath();
    ctx.moveTo(hx, fgzB.y);
    ctx.lineTo(hx + 300, fgzA.y);
    ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.setLineDash([7, 6]);
  ctx.rect(fgzA.x, fgzA.y, fgzB.x - fgzA.x, fgzB.y - fgzA.y);
  ctx.strokeStyle = 'rgba(180,120,0,0.75)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.setLineDash([]);

  const tee = worldToScreen(SHEET.teeX, SHEET.teeY);
  drawHouseRingsAt(ctx, tee.x, tee.y, SCALE);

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
  line(SHEET.nearHogX, 'rgba(193,18,31,0.7)', 5);
  line(SHEET.farHogX, 'rgba(193,18,31,0.92)', 6);
  line(SHEET.teeX, 'rgba(20,52,79,0.4)', 2);
  line(SHEET.backLineX, 'rgba(20,52,79,0.6)', 3);

  // Sidelines
  ctx.strokeStyle = 'rgba(20,52,79,0.75)';
  ctx.lineWidth = 3;
  for (const y of [topSide, bottomSide]) {
    ctx.beginPath();
    ctx.moveTo(SHEET_RECT.x, y);
    ctx.lineTo(SHEET_RECT.x + SHEET_RECT.width, y);
    ctx.stroke();
  }

  // Centre line
  const c1 = worldToScreen(0.4, 0);
  const c2 = worldToScreen(25.1, 0);
  ctx.beginPath();
  ctx.setLineDash([11, 8]);
  ctx.moveTo(c1.x, c1.y);
  ctx.lineTo(c2.x, c2.y);
  ctx.strokeStyle = 'rgba(29,111,184,0.42)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.setLineDash([]);

  // Hack
  const hack = worldToScreen(SHEET.hackX, 0);
  ctx.fillStyle = '#334155';
  roundRectPath(ctx, hack.x - 14, hack.y - 18, 11, 36, 4);
  ctx.fill();
  ctx.strokeStyle = 'rgba(248,252,255,0.7)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Line labels in the surround bands, with the free-guard zone named
  // inside its own shading. Every label a broadcast viewer would want.
  const hog = worldToScreen(SHEET.farHogX, 0);
  drawLabelPill(ctx, 'HOG LINE', hog.x, topSide - 24, '#8f0f1a');
  drawLabelPill(ctx, 'TEE LINE', tee.x, topSide - 24);
  const back = worldToScreen(SHEET.backLineX, 0);
  drawLabelPill(ctx, 'BACK LINE', back.x, bottomSide + 24);
  drawLabelPill(ctx, 'HACK', hack.x + 6, bottomSide + 24);
  const fgzLabel = worldToScreen((SHEET.farHogX + SHEET.teeX) / 2, 0);
  drawLabelPill(ctx, 'FREE-GUARD ZONE', fgzLabel.x, bottomSide - 20, '#7c5500');
  const centreLabel = worldToScreen(7.6, 0);
  drawLabelPill(ctx, 'CENTRE LINE', centreLabel.x, centreLabel.y - 54, '#1d5f94');
}

/** Fading brush marks left where sweepers have polished the ice. */
export function drawBrushTrail(ctx, trail) {
  for (const mark of trail) {
    const s = worldToScreen(mark.x, mark.y);
    drawBrushMark(ctx, s.x, s.y, mark.angle, 1, mark.alpha);
  }
}

function drawBrushMark(ctx, x, y, angle, scale, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  // Polished lane: bright cyan wash with a white core and streaks, so
  // the swept path reads clearly against the pebbled ice.
  ctx.fillStyle = `rgba(56,165,235,${0.36 * alpha})`;
  roundRectPath(ctx, -19, -9, 38, 18, 9);
  ctx.fill();
  ctx.fillStyle = `rgba(224,246,255,${0.5 * alpha})`;
  roundRectPath(ctx, -17, -5, 34, 10, 5);
  ctx.fill();
  ctx.fillStyle = `rgba(255,255,255,${0.75 * alpha})`;
  for (let i = -2; i <= 2; i++) ctx.fillRect(-17, i * 4 - 1, 34, 1.8);
  ctx.strokeStyle = `rgba(2,110,180,${0.5 * alpha})`;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-20, -10); ctx.lineTo(20, -10);
  ctx.moveTo(-20, 10); ctx.lineTo(20, 10);
  ctx.stroke();
  ctx.restore();
}

// Granite speckle per stone, deterministic from its id so a stone keeps
// its own grain as it slides and turns.
function graniteSpeckles(stone) {
  const random = createSeededRandom(7000 + (stone.id || 1) * 131);
  return Array.from({ length: 30 }, () => {
    const angle = random() * Math.PI * 2;
    const dist = Math.sqrt(random()) * 0.8;
    return {
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist,
      r: 0.03 + random() * 0.055,
      dark: random() > 0.45,
    };
  });
}

/**
 * One granite stone at screen position (sx, sy) with pixel radius r:
 * speckled granite body, running band, coloured handle with posts and
 * grip, contact shadow and a soft reflection on the ice below.
 */
export function drawStoneAt(ctx, sx, sy, r, stone, team, options = {}) {
  // Reflection: a pale mirrored smear under the stone.
  ctx.beginPath();
  ctx.ellipse(sx, sy + r * 0.92, r * 0.92, r * 0.34, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(190,225,250,0.35)';
  ctx.fill();
  // Contact shadow
  ctx.beginPath();
  ctx.ellipse(sx + r * 0.18, sy + r * 0.3, r, r * 0.82, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15,40,60,0.30)';
  ctx.fill();
  // Granite body
  const body = ctx.createRadialGradient(
    sx - r * 0.35, sy - r * 0.42, r * 0.18, sx, sy, r);
  body.addColorStop(0, '#f8fafc');
  body.addColorStop(0.55, '#ccd6e2');
  body.addColorStop(0.85, '#93a5ba');
  body.addColorStop(1, '#6d8098');
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.fillStyle = body;
  ctx.fill();
  // Speckled grain, turning with the stone
  ctx.save();
  ctx.beginPath();
  ctx.arc(sx, sy, r * 0.97, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(sx, sy);
  ctx.rotate(stone.angle || 0);
  for (const speck of graniteSpeckles(stone)) {
    ctx.beginPath();
    ctx.arc(speck.x * r, speck.y * r, Math.max(0.7, speck.r * r), 0, Math.PI * 2);
    ctx.fillStyle = speck.dark ? 'rgba(71,85,105,0.55)' : 'rgba(255,255,255,0.7)';
    ctx.fill();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(51,65,85,0.75)';
  ctx.lineWidth = Math.max(1.2, r * 0.09);
  ctx.stroke();
  // Running band
  ctx.beginPath();
  ctx.arc(sx, sy, r * 0.78, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(100,116,139,0.6)';
  ctx.lineWidth = Math.max(1.4, r * 0.11);
  ctx.stroke();
  // Rim highlight, top-left, like arena light catching the granite.
  ctx.beginPath();
  ctx.arc(sx, sy, r * 0.9, Math.PI * 1.05, Math.PI * 1.55);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = Math.max(1.4, r * 0.12);
  ctx.stroke();

  // Handle in team colours, rotating with the stone's turn: a coloured
  // cap, two posts and the grip bar across the top, with its own shadow.
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(stone.angle || 0);
  ctx.beginPath();
  ctx.arc(r * 0.06, r * 0.09, r * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15,23,42,0.28)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = team.primary;
  ctx.fill();
  ctx.strokeStyle = team.secondary;
  ctx.lineWidth = Math.max(1.6, r * 0.12);
  ctx.stroke();
  ctx.fillStyle = 'rgba(15,23,42,0.6)';
  ctx.fillRect(-r * 0.44, -r * 0.08, r * 0.14, r * 0.16);
  ctx.fillRect(r * 0.3, -r * 0.08, r * 0.14, r * 0.16);
  roundRectPath(ctx, -r * 0.54, -r * 0.16, r * 1.08, r * 0.32, r * 0.16);
  ctx.fillStyle = team.primary;
  ctx.fill();
  ctx.strokeStyle = 'rgba(15,23,42,0.55)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  roundRectPath(ctx, -r * 0.54, -r * 0.16, r * 1.08, r * 0.13, r * 0.065);
  ctx.fillStyle = 'rgba(255,255,255,0.4)';
  ctx.fill();
  ctx.restore();

  if (options.counting) {
    ctx.beginPath();
    ctx.arc(sx, sy, r + 5 + Math.sin((options.time || 0) * 4) * 1.5,
      0, Math.PI * 2);
    ctx.strokeStyle = '#f4b400';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  if (options.shotRock) {
    ctx.fillStyle = '#92400e';
    ctx.font = `800 ${Math.max(10, r * 0.72)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SHOT', sx, sy - r - 11);
  }
}

/** One stone on the main sheet; counting stones get a gold ring. */
export function drawStone(ctx, stone, team, options = {}) {
  if (stone.removed) return;
  const s = worldToScreen(stone.x, stone.y);
  drawStoneAt(ctx, s.x, s.y, stonePixelRadius(), stone, team, options);
}

/**
 * The House Cam: a zoomed inset of the house and guard zone, always on
 * during play. Stones in and near the house are drawn large with the
 * same granite and handles, counting stones ringed in gold, the guard
 * zone shaded and labelled, and a locator showing which part of the
 * sheet the inset is magnifying.
 */
export function drawHouseCam(ctx, stones, profiles, options = {}) {
  const rect = HOUSE_CAM_RECT;
  const view = { x: rect.x + 10, y: rect.y + 38, w: rect.w - 20, h: rect.h - 66 };
  // World window: guard zone through the back of the house.
  const win = { x0: 17.9, x1: 24.65, y0: -2.85, y1: 2.85 };
  const scale = Math.min(view.w / (win.x1 - win.x0), view.h / (win.y1 - win.y0));
  const originX = view.x + (view.w - (win.x1 - win.x0) * scale) / 2;
  const originY = view.y + (view.h - (win.y1 - win.y0) * scale) / 2;
  const toCam = (wx, wy) => ({
    x: originX + (wx - win.x0) * scale,
    y: originY + (wy - win.y0) * scale,
  });

  // Panel + header
  drawPanel(ctx, rect.x, rect.y, rect.w, rect.h, 'rgba(8,26,42,0.96)');
  ctx.beginPath();
  ctx.arc(rect.x + 24, rect.y + 20, 6, 0, Math.PI * 2);
  ctx.fillStyle = '#e11d48';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 19px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('HOUSE CAM', rect.x + 38, rect.y + 20);
  ctx.fillStyle = '#7dd3fc';
  ctx.font = '800 12px system-ui, sans-serif';
  ctx.fillText('ZOOM · LIVE', rect.x + 158, rect.y + 20);
  // Locator: whole sheet outline with the magnified window marked.
  const loc = { x: rect.x + rect.w - 72, y: rect.y + 9, w: 60, h: 22 };
  roundRectPath(ctx, loc.x, loc.y, loc.w, loc.h, 4);
  ctx.fillStyle = 'rgba(226,242,255,0.92)';
  ctx.fill();
  ctx.fillStyle = 'rgba(29,111,184,0.85)';
  const winLocX = loc.x + (win.x0 / 25.5) * loc.w;
  ctx.fillRect(winLocX, loc.y + 2, ((win.x1 - win.x0) / 25.5) * loc.w, loc.h - 4);
  ctx.beginPath();
  ctx.arc(loc.x + (SHEET.teeX / 25.5) * loc.w, loc.y + loc.h / 2, 4, 0, Math.PI * 2);
  ctx.strokeStyle = '#c1121f';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Ice inside the inset
  ctx.save();
  roundRectPath(ctx, view.x, view.y, view.w, view.h, 10);
  ctx.clip();
  const ice = ctx.createLinearGradient(view.x, 0, view.x + view.w, 0);
  ice.addColorStop(0, '#e8f3fb');
  ice.addColorStop(0.6, '#ffffff');
  ice.addColorStop(1, '#e8f3fb');
  ctx.fillStyle = ice;
  ctx.fillRect(view.x, view.y, view.w, view.h);
  for (const p of PEBBLES) {
    if (p.x < win.x0 || p.x > win.x1 || Math.abs(p.y) > 2.85) continue;
    const s = toCam(p.x, p.y);
    ctx.beginPath();
    ctx.arc(s.x, s.y, p.r * 1.25, 0, Math.PI * 2);
    ctx.fillStyle = p.bright
      ? `rgba(255,255,255,${p.a + 0.1})`
      : `rgba(80,130,175,${p.a + 0.04})`;
    ctx.fill();
  }
  // Guard-zone shading in the inset, left of the house.
  const gzA = toCam(win.x0, win.y0);
  const gzB = toCam(SHEET.teeX, win.y1);
  ctx.fillStyle = 'rgba(244,180,0,0.16)';
  ctx.fillRect(gzA.x, gzA.y, gzB.x - gzA.x, gzB.y - gzA.y);
  ctx.strokeStyle = 'rgba(217,150,0,0.22)';
  ctx.lineWidth = 5;
  for (let hx = gzA.x - 240; hx < gzB.x; hx += 24) {
    ctx.beginPath();
    ctx.moveTo(hx, gzB.y);
    ctx.lineTo(hx + 240, gzA.y);
    ctx.stroke();
  }

  const tee = toCam(SHEET.teeX, SHEET.teeY);
  drawHouseRingsAt(ctx, tee.x, tee.y, scale);

  // Centre and tee lines through the house.
  ctx.beginPath();
  ctx.setLineDash([9, 7]);
  ctx.moveTo(view.x, tee.y);
  ctx.lineTo(view.x + view.w, tee.y);
  ctx.strokeStyle = 'rgba(29,111,184,0.45)';
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(tee.x, view.y);
  ctx.lineTo(tee.x, view.y + view.h);
  ctx.strokeStyle = 'rgba(20,52,79,0.4)';
  ctx.lineWidth = 2;
  ctx.stroke();
  const back = toCam(SHEET.backLineX, 0);
  ctx.beginPath();
  ctx.moveTo(back.x, view.y);
  ctx.lineTo(back.x, view.y + view.h);
  ctx.strokeStyle = 'rgba(20,52,79,0.55)';
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Brush trail, magnified with everything else.
  for (const mark of options.trail || []) {
    if (mark.x < win.x0 - 0.5 || mark.x > win.x1) continue;
    const s = toCam(mark.x, mark.y);
    drawBrushMark(ctx, s.x, s.y, mark.angle, scale / SCALE, mark.alpha);
  }

  // Stones in or near the window, counting ringed in gold.
  const counting = new Set(options.countingIds || []);
  for (const stone of stones) {
    if (stone.removed) continue;
    if (stone.x < win.x0 - 0.4 || stone.x > win.x1 + 0.4
      || Math.abs(stone.y) > 3.2) continue;
    const s = toCam(stone.x, stone.y);
    drawStoneAt(ctx, s.x, s.y, SHEET.stoneRadius * scale, stone,
      profiles[stone.team], {
        counting: counting.has(stone.id),
        shotRock: options.closestId === stone.id && options.showShotLabel,
        time: options.time || 0,
      });
  }
  ctx.restore();

  // Inset frame + zone labels
  roundRectPath(ctx, view.x, view.y, view.w, view.h, 10);
  ctx.strokeStyle = 'rgba(125,211,252,0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();
  drawLabelPill(ctx, 'GUARD ZONE', view.x + 58, view.y + 18, '#7c5500');
  drawLabelPill(ctx, 'HOUSE', tee.x, view.y + view.h - 16, '#14344f');

  // Footer: who is counting right now, in team colours.
  const footY = rect.y + rect.h - 15;
  ctx.font = '800 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (options.countingTeam >= 0) {
    const team = profiles[options.countingTeam];
    ctx.beginPath();
    ctx.arc(rect.x + 92, footY, 8, 0, Math.PI * 2);
    ctx.fillStyle = team.primary;
    ctx.fill();
    ctx.strokeStyle = team.secondary;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#f4b400';
    ctx.fillText(
      `COUNTING: ${team.short} × ${options.countingPoints}`,
      rect.x + rect.w / 2 + 14, footY);
  } else {
    ctx.fillStyle = '#bfe3ff';
    ctx.fillText('HOUSE EMPTY — NO STONE COUNTING', rect.x + rect.w / 2, footY);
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
    const brushSwing = sweeping ? Math.sin(time * 22 + side) * 11 : side * 4;
    const brushX = s.x + dirX * 24 + perpX * brushSwing;
    const brushY = s.y + dirY * 24 + perpY * brushSwing;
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
    roundRectPath(ctx, -5, -14, 10, 28, 4);
    ctx.fillStyle = team.secondary;
    ctx.fill();
    ctx.strokeStyle = 'rgba(15,23,42,0.5)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
    // Jacket and head
    ctx.beginPath();
    ctx.ellipse(s.x, s.y, 12, 9.5, Math.atan2(dirY, dirX), 0, Math.PI * 2);
    ctx.fillStyle = team.primary;
    ctx.fill();
    ctx.strokeStyle = 'rgba(15,23,42,0.45)';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(s.x - dirX * 4, s.y - dirY * 4, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#f2c9a0';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(s.x - dirX * 4, s.y - dirY * 4, 6, Math.PI, Math.PI * 2);
    ctx.fillStyle = team.secondary;
    ctx.fill();
  }
}

/** The skip behind the house, broom down on the ice as the target. */
export function drawSkipInHouse(ctx, team, time) {
  const s = worldToScreen(24.45, 0);
  const brushX = s.x - 34;
  const brushY = s.y + 16 + Math.sin(time * 2) * 1.5;
  // Broom shaft from the skip's hands to the brush head on the ice.
  ctx.beginPath();
  ctx.moveTo(s.x - 4, s.y + 4);
  ctx.lineTo(brushX, brushY);
  ctx.strokeStyle = '#8d6e63';
  ctx.lineWidth = 3.5;
  ctx.stroke();
  ctx.save();
  ctx.translate(brushX, brushY);
  ctx.rotate(0.5);
  roundRectPath(ctx, -5, -13, 10, 26, 4);
  ctx.fillStyle = team.secondary;
  ctx.fill();
  ctx.strokeStyle = 'rgba(15,23,42,0.5)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
  // Jacket and head, facing down the sheet toward the hack.
  ctx.beginPath();
  ctx.ellipse(s.x, s.y, 12, 9.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = team.primary;
  ctx.fill();
  ctx.strokeStyle = 'rgba(15,23,42,0.6)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(s.x, s.y, 12, 4, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(s.x - 6, s.y, 6.5, 0, Math.PI * 2);
  ctx.fillStyle = '#f2c9a0';
  ctx.fill();
  ctx.strokeStyle = 'rgba(15,23,42,0.5)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(s.x - 6, s.y, 6.5, Math.PI * 0.5, Math.PI * 1.5);
  ctx.fillStyle = team.secondary;
  ctx.fill();
}

/** Dotted prediction of the shot about to be played. */
export function drawPredictionPath(ctx, path) {
  ctx.fillStyle = 'rgba(20,52,79,0.78)';
  path.forEach((point, i) => {
    if (i % 2 === 1) return;
    const s = worldToScreen(point.x, point.y);
    ctx.beginPath();
    ctx.arc(s.x, s.y, i === path.length - 1 ? 5.5 : 3.2, 0, Math.PI * 2);
    ctx.fill();
  });
  if (path.length) {
    const end = worldToScreen(path[path.length - 1].x, path[path.length - 1].y);
    ctx.beginPath();
    ctx.arc(end.x, end.y, stonePixelRadius(), 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(20,52,79,0.7)';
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
  ctx.moveTo(s.x - 12, s.y);
  ctx.lineTo(s.x + 12, s.y);
  ctx.moveTo(s.x, s.y - 12);
  ctx.lineTo(s.x, s.y + 12);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(s.x, s.y, 7.5, 0, Math.PI * 2);
  ctx.stroke();
}
