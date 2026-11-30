const colorsByEffect = {
  encore: ["#ffeabc", "#fac884", "#bd804c", "#fff1d4"],
  waltz: ["#f6badb", "#d3b2fa", "#fde1ec", "#bbc5f8"],
  prism: ["#b7fff1", "#a2caff", "#e1b4ff", "#f7e4ff"],
  ascension: ["#ffe3a6", "#ffa365", "#ee7555", "#f5c28c"],
  veil: ["#adffd9", "#83e6cf", "#a6bcff", "#e4d6ff"],
  oath: ["#f7e3ae", "#e5dbff", "#aebeff", "#b19bf1"],
};
const tau = 2 * Math.PI;
const limit = (x) => Math.max(0, Math.min(1, x));
const easeOut = (x) => 1 - (1 - limit(x)) ** 3;

function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
const random = seeded(77197);
const particles = Array.from({ length: 64 }, () => Array.from({ length: 7 }, random));

function oval(ctx, x, y, rx, ry, color, alpha, width = 1, start = 0, end = tau) {
  ctx.globalAlpha = limit(alpha);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(.1, rx), Math.max(.1, ry), 0, start, end);
  ctx.stroke();
}
function path(ctx, points, color, alpha, fill, width = 1) {
  ctx.globalAlpha = limit(alpha);
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (let index = 1; index < points.length; index++) ctx.lineTo(...points[index]);
  if (fill) {
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  } else {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}
function sparkle(ctx, x, y, size, color, alpha) {
  path(ctx, [[x - size, y], [x + size, y]], color, alpha, false, 1);
  path(ctx, [[x, y - size * 1.3], [x, y + size * 1.3]], color, alpha, false, 1);
}
function glow(ctx, x, y, r, color, alpha) {
  const paint = ctx.createRadialGradient(x, y, 0, x, y, r);
  paint.addColorStop(0, color);
  paint.addColorStop(1, color + "00");
  ctx.globalAlpha = limit(alpha);
  ctx.fillStyle = paint;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}
const painters = {
  encore(ctx, w, h, t, colors, anchor) {
    const { x, y } = anchor, life = limit(1 - t / 2.31), spread = easeOut(t / .77), size = Math.min(w, h);
    glow(ctx, x, y - 20, size * .39, colors[1], .33 * life);
    for (let i = 0; i < 3; i++) {
      const r = size * (.11 + spread * .27 + i * .045);
      oval(ctx, x, y + 8 + i * 3, r, r * .25, colors[i], life * .78, 1.5 - i * .25, Math.PI * .06 + i * .2, Math.PI * 1.58 + i * .25);
    }
    for (const side of [-1, 1]) {
      ctx.globalAlpha = limit(life * .88);
      ctx.strokeStyle = colors[1];
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + side * size * .09, y);
      ctx.bezierCurveTo(x + side * size * .41 * spread, y - 22, x + side * size * .13 * spread, y - size * .46,
        x + side * size * .50 * spread, y - size * (.18 + .34 * spread));
      ctx.stroke();
    }
    particles.slice(0, 53).forEach(([a, b, c, d, e, f], i) => {
      const u = t - c * .28;
      if (u < 0) return;
      const direction = a < .5 ? -1 : 1;
      const px = x + direction * (22 + (23 + b * size * .39) * easeOut(u * .92));
      const py = y - 68 - (55 + e * size * .48) * u + 95 * u * u;
      const alpha = life * (.42 + .58 * d), s = 1.2 + f * 3.1, color = colors[i % colors.length];
      if (i % 8 === 0) {
        sparkle(ctx, px, py, s + 1, color, alpha);
      } else {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(b * tau + u * (2 + e * 4));
        ctx.globalAlpha = limit(alpha);
        ctx.fillStyle = color;
        ctx.fillRect(-s / 2, -s / 4, s * 1.7, s * .55);
        ctx.restore();
      }
    });
  },
  waltz(ctx, w, h, t, colors, anchor) {
    const { x, y } = anchor, life = limit(1 - t / 2.55), size = Math.min(w, h), lift = easeOut(t / 1.13);
    glow(ctx, x, y - size * .20, size * .45, colors[1], .24 * life);
    oval(ctx, x, y - 3, size * (.19 + lift * .20), size * .09, colors[2], life * .72, 1.2, .07, Math.PI * 1.17);
    oval(ctx, x, y - 31, size * (.15 + lift * .23), size * .13, colors[1], life * .46, .8, Math.PI * .92, Math.PI * 1.91);
    particles.slice(0, 58).forEach(([a, b, c, d, e, f, g], i) => {
      const u = t - c * .36;
      if (u < 0) return;
      const angle = a * tau + u * (1.6 + b * 1.35), radius = size * (.06 + b * .22 + easeOut(u) * .14);
      const px = x + Math.cos(angle) * radius + Math.sin(u * 5 + i) * 15;
      const py = y - easeOut(u * .75) * size * (.17 + e * .42) + Math.sin(angle) * size * .14 + u * u * 11;
      const s = 2.7 + f * 5;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle + g * 3);
      ctx.scale(.56 + .44 * Math.abs(Math.sin(angle * 1.7)), 1);
      ctx.globalAlpha = limit(life * (.52 + .44 * d));
      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath();
      ctx.moveTo(0, s);
      ctx.bezierCurveTo(-s, -s / 4, -s * .48, -s, 0, -s * .61);
      ctx.bezierCurveTo(s * .75, -s, s * 1.02, -s * .05, 0, s);
      ctx.fill();
      ctx.restore();
    });
  },
  prism(ctx, w, h, t, colors, anchor) {
    const { x, y } = anchor, life = limit(1 - t / 2.38), rise = easeOut(t / .65), size = Math.min(w, h);
    glow(ctx, x, y - size * .14, size * .43, colors[1], .30 * life);
    for (let i = 0; i < 7; i++) {
      const s = i - 3, px = x + s * size * .083;
      const tipX = x + s * size * .18 * rise, tipY = y - size * (.47 + .12 * (1 - Math.abs(s) / 3)) * rise;
      path(ctx, [[px - 9, y], [tipX, tipY], [tipX + 9, tipY + 21], [px + 18, y]], colors[i % colors.length], (.16 + (.04 * (i % 3))) * life, true);
    }
    for (let j = 0; j < 3; j++) {
      const r = size * (.13 + rise * .26 + j * .033);
      path(ctx, [[x - r, y + 9], [x - r * .46, y + 23 + j * 2], [x + r * .46, y + 23 + j * 2], [x + r, y + 9]], colors[j], life * .9, false, 1.2);
    }
    particles.slice(0, 46).forEach(([a, b, c, d, e, f], i) => {
      const u = t - c * .30;
      if (u < 0) return;
      const px = x + (a - .5) * size * (.2 + easeOut(u) * .9), py = y - size * (.08 + b * .46) * easeOut(u) - e * u * 23;
      const s = 2 + f * 5;
      path(ctx, [[px - s, py + 2], [px + s * .2, py - s * 1.5], [px + s, py + s * .8]], colors[i % colors.length], life * (.58 + .4 * d), true);
    });
  },
  ascension(ctx, w, h, t, colors, { x, y }) {
    const size = Math.min(w, h), fade = limit((2.48 - t) / 1.42), rise = easeOut(t / .65);
    const span = Math.min(w * .39, size * .50), crestY = Math.max(55, y - size * .48);
    glow(ctx, x, y + 6, size * .34, colors[2], .48 * fade);
    oval(ctx, x, y + 6, size * (.10 + rise * .21), size * .063, colors[1], fade * .76, 1.6);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const spread = easeOut((t - i * .045) / .54);
        const start = x + side * (13 + i * 3), tipX = x + side * span * (.54 + i * .106) * spread;
        const tipY = crestY + size * (.036 * i - .105) * spread;
        const low = crestY + size * (.20 + i * .023);
        ctx.globalAlpha = limit(spread * fade * (.71 - i * .081));
        ctx.lineWidth = i === 0 ? 2.3 : 1.65;
        ctx.strokeStyle = colors[i % colors.length];
        ctx.beginPath();
        ctx.moveTo(start, low);
        ctx.quadraticCurveTo(x + side * span * .27, crestY + size * .04, tipX, tipY);
        ctx.quadraticCurveTo(tipX - side * span * .17, tipY + size * .10, tipX - side * span * .33, tipY + size * .16);
        ctx.stroke();
      }
    }
    const core = crestY + size * .086 - rise * size * .10;
    glow(ctx, x, core, size * .11, colors[1], rise * .40 * fade);
    path(ctx, [[x, core - 13], [x + 8, core], [x, core + 13], [x - 8, core]], colors[0], rise * .88 * fade, false, 1.5);
    particles.slice(0, 64).forEach(([a, b, c, d, e, f], i) => {
      const u = t - c * .89;
      if (u < 0) return;
      const px = x + (a - .5) * size * (.25 + easeOut(u) * .76) + Math.sin(u * 4 + i) * 8;
      const py = y + 8 - (size * (.19 + b * .57)) * easeOut(u * .68) + u * u * 10;
      const opacity = fade * (.40 + .58 * e), color = colors[i % colors.length], length = 3 + f * 9;
      path(ctx, [[px + Math.sin(u + i) * 2, py + length], [px, py]], color, opacity, false, 1 + d * 1.4);
    });
  },
  veil(ctx, w, h, t, colors, { x, y }) {
    const size = Math.min(w, h), unfurl = easeOut(t / .66), fade = limit((2.55 - t) / 1.63);
    const wave = (u, layer) => {
      const breath = Math.sin(u * 3.5 * Math.PI - t * 1.75 + layer * 1.3) * size * .042;
      return Math.max(38, y - size * (.56 - layer * .092)) + breath + Math.cos(u * tau + layer) * size * .034;
    };
    glow(ctx, x, y - size * .22, size * .38, colors[1], .24 * fade);
    for (let layer = 0; layer < 2; layer++) {
      const width = w * (.31 + unfurl * .59), from = (w - width) * .5;
      const ribbon = ctx.createLinearGradient(from, 0, from + width, 0);
      ribbon.addColorStop(0, colors[layer + 1] + "00");
      ribbon.addColorStop(.21, colors[layer + 1]);
      ribbon.addColorStop(.54, colors[layer]);
      ribbon.addColorStop(.79, colors[layer + 2]);
      ribbon.addColorStop(1, colors[layer + 2] + "00");
      const top = Array.from({ length: 39 }, (_, i) => [from + width * i / 38, wave(i / 38, layer)]);
      const fringe = top.map(([px, py], i) => [px, py + size * (.09 + .04 * Math.sin(i * .44 - t * 1.8 + layer))]).reverse();
      path(ctx, [...top, ...fringe], ribbon, (.21 - layer * .04) * unfurl * fade, true);
      path(ctx, top, ribbon, (.89 - layer * .25) * unfurl * fade, false, layer ? 1.1 : 2);
      for (let i = 2; i < 48; i++) {
        const u = i / 49, px = from + width * u, py = wave(u, layer), opacity = Math.sin(u * Math.PI);
        const length = size * (.065 + .095 * opacity + .028 * Math.sin(i * 2.5 + t * 3));
        const ray = ctx.createLinearGradient(px, py, px, py + length);
        ray.addColorStop(0, colors[(i + layer) % 3]);
        ray.addColorStop(1, colors[(i + layer) % 3] + "00");
        path(ctx, [[px, py], [px + 4 * Math.sin(u * 4 + t), py + length]], ray, .47 * opacity * unfurl * fade, false, 1.15);
      }
    }
    oval(ctx, x, y + 6, size * (.14 + unfurl * .27), size * .059, colors[0], .37 * fade, 1, .3, Math.PI * 1.72);
    particles.slice(0, 28).forEach(([a, b, c, d], i) => {
      const px = w * (.08 + a * .84), py = wave(a, 1) + size * (.08 + b * .2) + t * (8 + c * 18);
      sparkle(ctx, px, py, 1 + d * 1.8, colors[i % colors.length], fade * unfurl * (.24 + .45 * c));
    });
  },
  oath(ctx, w, h, t, colors, { x, y }) {
    const size = Math.min(w, h), span = Math.min(w * .36, size * .37);
    const crestY = Math.max(67, y - size * .53), fade = limit((2.51 - t) / 1.4);
    const map = [[-1, .23], [-.78, -.21], [-.43, .04], [0, -.40], [.43, .04], [.78, -.21], [1, .23]];
    const stars = map.map(([u, v]) => [x + u * span, crestY + v * span]);
    for (let i = 1; i < stars.length; i++) {
      const draw = limit((t - (i - 1) * .115) / .21), [ax, ay] = stars[i - 1], [bx, by] = stars[i];
      if (draw > 0) path(ctx, [[ax, ay], [ax + (bx - ax) * draw, ay + (by - ay) * draw]], colors[2], fade * .76, false, 1.5);
    }
    const underline = limit((t - .66) / .37), [leftX, leftY] = stars[0], [rightX, rightY] = stars.at(-1);
    path(ctx, [[leftX, leftY], [leftX + (rightX - leftX) * underline, leftY + (rightY - leftY) * underline]], colors[3], fade * .57, false, 1);
    stars.forEach(([px, py], i) => {
      const ignition = easeOut((t - i * .115) / .26), radius = i === 3 ? 7 : 3.4;
      const shine = fade * ignition * (.78 + .22 * Math.sin(t * 7 + i));
      glow(ctx, px, py, radius * 3.9, colors[i === 3 ? 0 : 2], shine * .51);
      sparkle(ctx, px, py, radius, colors[i === 3 ? 0 : 1], shine);
      if (i === 3) path(ctx, [[px, py - 10], [px + 6, py], [px, py + 10], [px - 6, py]], colors[0], shine, false, 1.2);
    });
    const orbit = easeOut(t / .63), radius = size * (.13 + orbit * .29), angle = t * 2.65;
    oval(ctx, x, y + 7, radius, radius * .23, colors[3], fade * .69, 1.2, angle, angle + Math.PI * 1.34);
    oval(ctx, x, y + 8, radius * .87, radius * .18, colors[1], fade * .48, .9, angle + 1.35, angle + Math.PI * 1.12 + 1.35);
    for (let i = 0; i < 3; i++) {
      const a = angle + i * tau / 3;
      sparkle(ctx, x + Math.cos(a) * radius, y + 7 + Math.sin(a) * radius * .23, 2.7, colors[i], fade * .9);
    }
  }
};

export const VICTORY_EFFECT_MS = 2550;

export function createVictoryEffects(canvas, stage) {
  const ctx = canvas.getContext("2d");
  let frame = 0;

  function clear() {
    cancelAnimationFrame(frame);
    frame = 0;
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    canvas.hidden = true;
  }

  function play(effect, step, delay, reducedMotion) {
    clear();
    if (!ctx) return;
    const paint = painters[effect];
    const colors = colorsByEffect[effect];
    const start = performance.now() + delay;

    function draw(time) {
      const width = stage.clientWidth, height = stage.clientHeight;
      const bounds = stage.getBoundingClientRect(), plinth = step.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const ratio = Math.min(devicePixelRatio || 1, 2);
      const pixelsWide = Math.round(width * ratio), pixelsHigh = Math.round(height * ratio);
      if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
        canvas.width = pixelsWide;
        canvas.height = pixelsHigh;
      }
      const anchor = {
        x: (plinth.left + plinth.width / 2 - bounds.left) * width / bounds.width,
        y: (plinth.top - bounds.top) * height / bounds.height,
      };
      canvas.hidden = false;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      paint(ctx, width, height, time, colors, anchor);
      ctx.globalAlpha = 1;
    }

    if (reducedMotion) {
      draw(.82);
      return;
    }
    function tick(now) {
      const elapsed = now - start;
      if (elapsed >= VICTORY_EFFECT_MS) { clear(); return; }
      if (elapsed >= 0) draw(elapsed / 1000);
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  }

  return { play, clear };
}
