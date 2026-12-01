// Shared terrain fracture for the deployment picker and live matches.
const RASTER_SCALE = 128;
const RASTER_WIDTH = 332;
const RASTER_HEIGHT = 190;
const ORIGIN_X = RASTER_WIDTH / 2;
const ORIGIN_Y = RASTER_HEIGHT / 2;

// Adjacent plates share these jagged seams. Opening the plates exposes the
// material underneath instead of drawing outlines over the board.
const seams = [
  [[-.10,-.04],[-.24,-.10],[-.39,-.08],[-.52,-.17],[-.69,-.15],[-.82,-.25],[-1.04,-.28]],
  [[.02,-.08],[.08,-.17],[.04,-.25],[.21,-.30],[.23,-.41],[.37,-.50]],
  [[.13,-.01],[.26,-.04],[.41,.025],[.58,.006],[.73,.092],[.88,.067],[1.09,.105]],
  [[.045,.08],[.16,.15],[.22,.235],[.18,.31],[.33,.37],[.43,.46]],
  [[-.09,.065],[-.23,.13],[-.32,.24],[-.50,.25],[-.60,.35],[-.79,.40]],
];
const outerEdges = [
  [[-.93,-.37],[-.75,-.40],[-.65,-.49],[-.45,-.46],[-.27,-.55],[-.07,-.50],[.17,-.56]],
  [[.53,-.43],[.69,-.39],[.74,-.31],[.95,-.25],[.91,-.15],[1.06,-.08]],
  [[1.08,.20],[.94,.27],[.80,.28],[.75,.35],[.59,.43]],
  [[.25,.54],[.10,.52],[-.11,.56],[-.26,.49],[-.43,.53],[-.59,.45]],
  [[-.93,.31],[-1.08,.29],[-1.09,.20],[-1.19,.14],[-1.12,.047],[-1.17,-.05],[-1.09,-.14]],
];
const plates = seams.map((left, index) => {
  const right = seams[(index + 1) % seams.length];
  const perimeter = [left.at(-1), ...outerEdges[index], right.at(-1)];
  return { left, right, vertices: [...left, ...outerEdges[index], ...right.slice().reverse()],
    rim: perimeter };
});
const footprint = plates.flatMap(plate => plate.rim.slice(0, -1));

const limit = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const smooth = value => { const x = limit(value); return x * x * (3 - 2 * x); };

function outline(ctx, points, close = true) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  if (close) ctx.closePath();
}

function soften(ctx, x, y, width, height, tint, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, height / width);
  ctx.globalAlpha = alpha;
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, width);
  gradient.addColorStop(0, tint);
  gradient.addColorStop(1, 'transparent');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(0, 0, width, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function groundCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = RASTER_WIDTH;
  canvas.height = RASTER_HEIGHT;
  return canvas;
}

export function captureEmberglassGround(source, point, radius) {
  if (!(source?.image?.naturalWidth ?? source?.image?.width)) return null;
  const patch = groundCanvas();
  const ctx = patch.getContext('2d');
  const scale = RASTER_SCALE / radius;
  ctx.setTransform(scale, 0, 0, scale, ORIGIN_X - point.x * scale, ORIGIN_Y - point.y * scale);
  if (source.brightness !== undefined) {
    ctx.filter = `saturate(${source.saturation}) brightness(${source.brightness})`;
  }
  ctx.drawImage(source.image, source.x, source.y, source.width, source.height);
  return patch;
}

function liftedPlate(plate, opening, kick) {
  const a = plate.left.at(-1), b = plate.right.at(-1);
  const dx = (a[0] + b[0]) * .095, dy = (a[1] + b[1]) * .14;
  const move = ([x, y]) => {
    const nearImpact = limit(1 - Math.hypot(x, y * 1.48) * .82);
    return [x + dx * opening * nearImpact, y + dy * opening * nearImpact - kick * nearImpact];
  };
  return {
    vertices: plate.vertices.map(move), edges: [plate.left.map(move), plate.right.map(move)],
    thickness: .022 + kick * .55,
    shiftX: dx * opening * .52, shiftY: (dy * opening - kick) * .52,
  };
}

function drawPlateDepth(ctx, plate) {
  const { vertices, thickness } = plate;
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i], b = vertices[(i + 1) % vertices.length];
    if (a[0] <= b[0]) continue;
    const shade = ctx.createLinearGradient(a[0], a[1], a[0], a[1] + thickness);
    shade.addColorStop(0, '#0a091195');
    shade.addColorStop(1, '#0a0911e0');
    outline(ctx, [a, b, [b[0], b[1] + thickness], [a[0], a[1] + thickness]]);
    ctx.fillStyle = shade;
    ctx.fill();
  }
}

function drawPlateSurface(ctx, plate, texture) {
  ctx.save();
  outline(ctx, plate.vertices);
  if (texture) {
    ctx.clip();
    ctx.drawImage(texture, plate.shiftX - ORIGIN_X / RASTER_SCALE, plate.shiftY - ORIGIN_Y / RASTER_SCALE,
      RASTER_WIDTH / RASTER_SCALE, RASTER_HEIGHT / RASTER_SCALE);
  } else {
    // The 3D fallback board shows through the plate faces.
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    ctx.fill();
  }
  ctx.restore();
}

function drawFractureRims(ctx, plate) {
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'bevel';
  for (const [side, edge] of plate.edges.entries()) {
    outline(ctx, edge.slice(0, 5), false);
    ctx.strokeStyle = side === 0 ? '#fff5e948' : '#110e1844';
    ctx.lineWidth = .016;
    ctx.stroke();
  }
}

let surface;
let ctx;
export function paintEmberglassGround(target, impact, radius, texture) {
  if (impact <= 0) return;
  if (!surface) {
    surface = groundCanvas();
    ctx = surface.getContext('2d');
  }
  const opening = smooth(impact / .18);
  const kick = .055 * Math.sin(Math.PI * limit(impact / .47));
  const fade = 1 - smooth((impact - .57) / .43);
  ctx.setTransform(RASTER_SCALE, 0, 0, RASTER_SCALE, ORIGIN_X, ORIGIN_Y);
  ctx.clearRect(-1.3, -.75, 2.6, 1.5);

  ctx.save();
  outline(ctx, footprint);
  ctx.clip();
  ctx.fillStyle = '#151220bf';
  ctx.fillRect(-1.25, -.65, 2.5, 1.3);
  soften(ctx, 0, .025, .47, .25, '#090811', .83);
  const raised = plates.map(plate => liftedPlate(plate, opening, kick));
  for (const plate of raised) drawPlateDepth(ctx, plate);
  for (const plate of raised) drawPlateSurface(ctx, plate, texture);
  for (const plate of raised) drawFractureRims(ctx, plate);
  ctx.restore();

  // The displaced floor fades into the original painting near the outer tips.
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.scale(1, .55);
  const edge = ctx.createRadialGradient(0, 0, .69, 0, 0, 1.20);
  edge.addColorStop(0, '#ffffff');
  edge.addColorStop(.66, '#ffffffbe');
  edge.addColorStop(1, '#ffffff00');
  ctx.fillStyle = edge;
  ctx.fillRect(-1.3, -1.4, 2.6, 2.8);
  ctx.restore();

  const scale = radius / RASTER_SCALE;
  target.save();
  target.globalAlpha = opening * fade;
  target.drawImage(surface, -ORIGIN_X * scale, -ORIGIN_Y * scale, RASTER_WIDTH * scale, RASTER_HEIGHT * scale);
  target.restore();
}
