import { ARENA_SKINS } from "./arena-skin-catalog.js";

// Ambient painters work in the original art coordinates so moving water, lamps, and dust
// stay attached to the scenery in both the lobby preview and the match.
const tau = 2 * Math.PI;
const clamp = (n) => Math.max(0, Math.min(1, n));
const lerp = (a, b, t) => a + (b - a) * t;
const fraction = (n) => n - Math.floor(n);

const seeds = Array.from({ length: 54 }, (_, i) => [
  fraction((i + 1) * .61803399), fraction((i + 7) * .41421356),
  fraction((i + 13) * .73205081), fraction((i + 23) * .27182818),
]);

function polygon(ctx, points, width, height) {
  ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x * width, y * height) : ctx.moveTo(x * width, y * height));
  ctx.closePath();
}

function path(ctx, points, color, alpha = 1, width = 1) {
  ctx.save();
  ctx.globalAlpha = clamp(alpha);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.stroke();
  ctx.restore();
}

function glow(ctx, x, y, rx, ry, color, alpha) {
  ctx.save();
  ctx.globalAlpha = clamp(alpha);
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, color + "00");
  ctx.fillStyle = gradient;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

function beam(ctx, [x, y], direction, reach, spread, color, alpha) {
  const end = (angle) => [x + reach * Math.cos(angle), y + reach * Math.sin(angle)];
  const gradient = ctx.createLinearGradient(x, y, ...end(direction));
  gradient.addColorStop(0, color);
  gradient.addColorStop(.48, color + "80");
  gradient.addColorStop(1, color + "00");
  ctx.save();
  ctx.globalAlpha = clamp(alpha);
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(...end(direction - spread));
  ctx.lineTo(...end(direction + spread));
  ctx.fill();
  ctx.restore();
}

function ember(ctx, w, h, t, boost, combat) {
  for (const [x, y] of [[.279,.331],[.725,.331]]) {
    const flicker = .73 + .15 * Math.sin(t * 2.2 + x * 14) + .08 * Math.sin(t * 5.1);
    glow(ctx, x * w, y * h, w * .092, h * .12, "#ff9d41", (combat ? .59 : .31) * boost * flicker);
  }
  for (const [i, [a,b,c,d]] of seeds.entries()) {
    if (!combat && i > 27) break;
    const drift = fraction(b + t * (.09 + c * .07));
    const side = i % 2 ? 1 : -1;
    const x = (.5 + side * (.29 + a * .22) + Math.sin(drift * 6 + i) * .031) * w;
    const y = (.99 - drift * (.51 + c * .3)) * h;
    const alpha = Math.sin(drift * Math.PI) * (.25 + d * .50) * boost;
    const radius = Math.max(.7, w * (.0008 + a * .00125));
    glow(ctx, x, y, radius * 4.5, radius * 4, "#ff6b30", alpha * .33);
    path(ctx, [[x, y], [x - side * radius, y + radius * 2.2]], i % 3 ? "#ffac5c" : "#ffe1a1", alpha, radius);
  }
  for (const [i, [x, y, fall]] of [[.054,.527,.211],[.964,.523,.17],[.926,.554,.11]].entries()) {
    for (let j = 0; j < 6; j++) {
      const down = fraction(j / 6 + t * (.41 + i * .058));
      const px = (x + (j % 3 - 1) * .003 - down * .005) * w;
      const py = (y + down * fall) * h;
      path(ctx, [[px, py], [px - 1, py + h * .032]], "#ffd879", boost * Math.sin(down * Math.PI) * (combat ? .68 : .43), Math.max(1, w * .0018));
    }
  }
}

function moon(ctx, w, h, t, boost, combat) {
  const source = [.887 * w, .167 * h];
  const heading = Math.PI + .065 + Math.sin(t * (combat ? .99 : .78)) * .196;
  const lamp = combat ? "#67f4ee" : "#cde8ff";
  beam(ctx, source, heading, w * .80, .064, lamp, boost * (combat ? .66 : .34));
  beam(ctx, source, heading, w * .69, .021, "#edffff", boost * (combat ? .36 : .23));
  glow(ctx, ...source, w * .035, h * .06, lamp, boost * (combat ? .88 : .55));

  const shores = [[.047,.658,.102,1], [.951,.684,.083,-1], [.824,.444,.057,-1]];
  for (const [i, [coastX, coastY, width, side]] of shores.entries()) {
    for (let crest = 0; crest < 3; crest++) {
      const speed = (combat ? .50 : .31) * (1 + crest * .23);
      const wave = fraction(t * speed + i * .19 + crest * .34);
      const x = (coastX + side * (wave - .5) * width * .59) * w;
      const y = (coastY + (wave - .5) * .125) * h;
      const span = width * w * (.33 + .48 * wave) * (1 - crest * .10);
      const alpha = Math.sin(wave * Math.PI) ** 1.3 * boost * (combat ? .79 : .61) * (1 - crest * .09);
      const foam = ctx.createLinearGradient(x - span, 0, x + span, 0);
      foam.addColorStop(0, "#7cfef100");
      foam.addColorStop(.32, "#53f5e6");
      foam.addColorStop(.51, "#d5ffff");
      foam.addColorStop(1, "#65f4ff00");
      const crestLine = Array.from({ length: 19 }, (_, point) => {
        const u = point / 9 - 1;
        return [x + u * span, y + (u * side * .012 + u * u * .023 + Math.sin(u * 7 + wave * 4) * .005) * h];
      });
      glow(ctx, x, y + h * .006, span * 1.52, h * .047, "#47eee6", alpha * .63);
      path(ctx, crestLine, "#5af5eb", alpha * .22, Math.max(1.2, w * .013));
      path(ctx, crestLine, foam, alpha, Math.max(1.05, w * .0036));
    }
  }
  for (let i = 0; i < 12; i++) {
    const travel = fraction(i / 12 + t * .38);
    const center = (.718 + Math.sin(i * 2 + t * 1.6) * .033 * travel) * w;
    const length = (.018 + travel * .04) * w;
    const y = (.247 + travel * .129) * h;
    const gleam = ctx.createLinearGradient(center - length, 0, center + length, 0);
    gleam.addColorStop(0, "#c0daff00"); gleam.addColorStop(.50, "#e4f5ff"); gleam.addColorStop(1, "#d8efff00");
    path(ctx, [[center - length, y], [center + length, y + h * .002]], gleam, boost * Math.sin(travel * Math.PI) * (combat ? .42 : .32), Math.max(1, w * .0022));
  }
  for (let i = 0; i < 5; i++) {
    const drift = fraction(i / 5 + t * (combat ? .081 : .064));
    const x = (drift * 1.56 - .28) * w;
    const y = (.955 - (i % 2) * .039 + Math.sin(t * .79 + i) * .013) * h;
    glow(ctx, x, y, w * .22, h * .105, "#adc8ec", boost * (combat ? .42 : .35));
    glow(ctx, x - w * .019, y - h * .028, w * .17, h * .041, "#d3e6fc", boost * (combat ? .26 : .20));
  }
}

function frost(ctx, w, h, t, boost, combat) {
  for (let layer = 0; layer < 2; layer++) {
    const color = layer === 0 ? "#96ffe8" : "#c5a8ff";
    const ribbon = ctx.createLinearGradient(.33 * w, 0, .90 * w, 0);
    ribbon.addColorStop(0, color + "00");
    ribbon.addColorStop(.43, color);
    ribbon.addColorStop(1, color + "00");
    const top = Array.from({ length: 48 }, (_, i) => {
      const u = i / 47;
      return [( .32 + u * .57) * w, (.085 + layer * .045 + Math.sin(u * 5.5 + t * .7 + layer * 1.6) * .033 + (1-u) * .055) * h];
    });
    const bottom = top.map(([x, y], i) => [x, y + (.055 + .025 * Math.sin(i * .4 + t)) * h]).reverse();
    ctx.save();
    ctx.globalAlpha = (combat ? .20 : .09) * boost;
    ctx.fillStyle = ribbon;
    ctx.beginPath();
    [...top, ...bottom].forEach(([x,y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.fill();
    ctx.restore();
    path(ctx, top, ribbon, (combat ? .41 : .14) * boost, Math.max(1, w * .002));
  }
  for (const [i, [a,b,c,d]] of seeds.entries()) {
    if (!combat && i > 34) break;
    const edge = i % 2 ? 1 : -1;
    const flake = fraction(b + t * (.115 + c * .055));
    const x = (.5 + edge * (.26 + a * .24) + Math.sin(flake * 5 + i) * .039 + flake * (combat ? .055 : .02)) * w;
    const y = (-.05 + flake * 1.10) * h;
    const alpha = Math.sin(Math.PI * flake) * (.34 + d * .37) * boost;
    path(ctx, [[x, y], [x - w * (combat ? .0055 : .0019), y - h * .0025]], "#f2faff", alpha, Math.max(.8, w * (.0012 + c * .0012)));
  }
  for (const [x,y] of [[.195,.443],[.803,.443],[.274,.345],[.724,.344]]) {
    glow(ctx, x * w, y * h, w * .058, h * .11, combat ? "#b895ff" : "#ffe5ac", boost * (combat ? .54 : .26) * (.87 + .13 * Math.sin(t * 2.2 + y * 7)));
  }
}

const duneGusts = [
  { offset: .40, ground: .348, length: .19, lift: .021, speed: .091, density: .51 },
  { offset: .65, ground: .837, length: .26, lift: .041, speed: .105, density: .76 },
  { offset: .51, ground: .919, length: .32, lift: .065, speed: .115, density: 1 },
  { offset: .77, ground: .982, length: .36, lift: .044, speed: .123, density: .85 },
];
let sandPuff;

function createSandPuff() {
  const stamp = document.createElement("canvas");
  stamp.width = 96;
  stamp.height = 64;
  const ctx = stamp.getContext("2d");
  const texture = ctx.createImageData(stamp.width, stamp.height);
  for (let y = 0; y < stamp.height; y++) {
    const v = y / (stamp.height - 1) * 2 - 1;
    for (let x = 0; x < stamp.width; x++) {
      const u = x / (stamp.width - 1) * 2 - 1;
      const edge = clamp(1 - u * u - v * v);
      const curl = .16 * Math.sin(u * 7 + v * 4) + .13 * Math.sin(u * 14 - v * 9) + .10 * Math.sin(u * 29 + v * 17);
      const grain = fraction(Math.sin((x + 3) * 12.9898 + y * 78.233) * 43758.5453);
      const shade = clamp(.53 + curl + (grain - .5) * .22 - v * .20);
      const i = (y * stamp.width + x) * 4;
      texture.data[i] = lerp(190, 255, shade);
      texture.data[i + 1] = lerp(145, 230, shade);
      texture.data[i + 2] = lerp(86, 176, shade);
      texture.data[i + 3] = 250 * edge ** 1.8 * clamp(.59 + curl + (grain - .5) * .39);
    }
  }
  ctx.putImageData(texture, 0, 0);
  return stamp;
}

function driftingSand(ctx, w, h, t, boost, combat) {
  if (boost <= 0) return;
  sandPuff ??= createSandPuff();
  const time = t * .85;
  ctx.save();
  for (const [index, gust] of duneGusts.entries()) {
    const { offset, ground, length, lift, speed, density } = gust;
    const travel = fraction(offset + time * speed * (combat ? 1.23 : 1));
    const head = (travel * 1.58 - .27) * w;
    const gustWidth = length * w * (.84 + .19 * Math.sin(Math.PI * travel));
    const swell = .83 + .17 * Math.sin(time * 1.65 + index * 2.4);
    const height = lift * h * swell;
    const intensity = boost * density * Math.sin(travel * Math.PI) * (combat ? 1 : .77);
    const elevation = (along) => Math.exp(-((along - .80) ** 2) / .034) * (.84 + Math.sin(time * 1.77 - along * 6) * .16);

    // Overlapping, textured puffs form a bank with a thin tail and a raised crest.
    for (let i = 0; i <= 12; i++) {
      const along = i / 12;
      const crest = elevation(along);
      const x = head - (1 - along) * gustWidth;
      const y = ground * h - crest * height * .79 + Math.sin(time * 2.6 + along * 12 + index) * height * .075;
      const puffWidth = gustWidth * (.26 + crest * .13);
      const puffHeight = height * (.60 + crest * .66);
      const blend = Math.sin(along * Math.PI) ** .66;
      ctx.globalAlpha = clamp(intensity * blend * (.37 + crest * .23));
      ctx.drawImage(sandPuff, x - puffWidth / 2, y - puffHeight / 2, puffWidth, puffHeight);
    }

    // The larger grains hop out of the crest, then fall into its wake.
    const count = index === 0 ? 14 : combat ? 38 : 30;
    for (let i = 0; i < count; i++) {
      const [a,b,c,d] = seeds[(i + index * 13) % seeds.length];
      const hop = fraction(b + time * (.86 + c * .7));
      const along = clamp(a * .87 + hop * .13);
      const airborne = 4 * hop * (1 - hop);
      const x = head - (1 - along) * gustWidth;
      const y = ground * h - height * (elevation(along) * .66 + airborne * (.19 + d * .71)) + (c - .47) * height * .52;
      const size = Math.max(.43, w * (.00042 + d * .00092)) * (.62 + density * .38);
      ctx.globalAlpha = clamp(intensity * Math.sin(along * Math.PI) * Math.sin(hop * Math.PI) * (.30 + d * .48));
      ctx.fillStyle = i % 3 ? "#ffe5ac" : "#cd9a5d";
      ctx.beginPath();
      ctx.ellipse(x, y, size * (1 + c * .45), size, -.3, 0, tau);
      ctx.fill();
    }
  }
  ctx.restore();
}

function dune(ctx, w, h, t, boost, combat) {
  const swaying = Math.sin(t * 1.9) * .09;
  ctx.save();
  polygon(ctx, ARENA_SKINS.dune.board, w, h);
  ctx.clip();
  for (const side of [-1, 1]) {
    const x = (.5 + side * .383) * w, y = h * .665;
    for (let i = 0; i < 4; i++) {
      const angle = -.52 + i * .40 + swaying * side;
      const length = w * (.108 + .012 * (i % 3));
      const trunk = (f) => [x - side * f * length * Math.cos(angle), y + f * length * Math.sin(angle) - f * f * h * .037];
      ctx.fillStyle = "#603d31";
      ctx.globalAlpha = clamp(boost * .16);
      for (let leaflet = 2; leaflet < 10; leaflet++) {
        const f = leaflet / 10;
        const [bx, by] = trunk(f);
        const [tx, ty] = trunk(f + .12);
        const blade = Math.sin(f * Math.PI) * h * .030;
        for (const tilt of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.quadraticCurveTo(bx - side * w * .018, by + tilt * blade, tx - side * w * .018, ty + tilt * blade * 1.3);
          ctx.quadraticCurveTo(tx - side * w * .011, ty + tilt * blade * .47, tx, ty);
          ctx.fill();
        }
      }
    }
  }
  ctx.restore();

  driftingSand(ctx, w, h, t, boost, combat);
  for (const [i, x] of [.049,.951].entries()) {
    const glint = (.5 + .5 * Math.sin(t * 1.65 + i * 2.8)) ** 4;
    const source = [x * w, .362 * h];
    const color = "#fff0a8";
    glow(ctx, ...source, w * .027, h * .050, color, boost * (.16 + glint * (combat ? .76 : .55)));
    if (combat) beam(ctx, source, (i ? Math.PI : 0) + .10 * Math.sin(t * 1.12 + i), w * .20, .13, color, boost * glint * .28);
  }
}

const jadeFalls = [
  { lip: [.112,.479], pool: [.144,.607], width: .041 },
  { lip: [.832,.413], pool: [.827,.507], width: .043 },
  { lip: [.907,.510], pool: [.895,.590], width: .030 },
  { lip: [.911,.624], pool: [.902,.754], width: .039 },
  { lip: [.941,.756], pool: [.946,.865], width: .035 },
];

function waterfall(ctx, w, h, time, intensity, { lip, pool, width }, stream) {
  const top = lip[1] * h, bottom = pool[1] * h;
  const height = bottom - top;
  const center = (depth) => lerp(lip[0], pool[0], depth) + Math.sin(depth * Math.PI) * .004;
  const halfWidth = (depth) => width * (.45 + .13 * depth * depth);
  const edge = (side) => Array.from({ length: 9 }, (_, i) => {
    const depth = i / 8;
    return [center(depth) + side * halfWidth(depth), lerp(lip[1], pool[1], depth)];
  });

  ctx.save();
  polygon(ctx, [...edge(-1), ...edge(1).reverse()], w, h);
  ctx.clip();
  const wash = ctx.createLinearGradient(0, top, 0, bottom);
  wash.addColorStop(0, "#ebfff000");
  wash.addColorStop(.21, "#cff7ec93");
  wash.addColorStop(.74, "#a3d8da80");
  wash.addColorStop(1, "#e8fff1b0");
  ctx.fillStyle = wash;
  ctx.globalAlpha = clamp(intensity * .37);
  ctx.fillRect(Math.min(lip[0], pool[0]) * w - width * w, top, (Math.abs(lip[0] - pool[0]) + width * 2) * w, height);
  ctx.globalAlpha = 1;

  for (let i = 0; i < 12; i++) {
    const [a,b,c,d] = seeds[(i + stream * 9) % seeds.length];
    const fall = fraction(a + time * (.63 + c * .16));
    const depth = fall * (.59 + fall * .48);
    const x = (center(depth) + (b - .5) * width * .72 + Math.sin(fall * 5 + d * tau) * width * .10) * w;
    const y = top + height * depth;
    const foam = Math.sin(fall * Math.PI) ** .75;
    glow(ctx, x, y, width * w * (.17 + .13 * d), height * (.16 + c * .18), i % 3 ? "#c4eee4" : "#f5fff3", intensity * foam * (.21 + .24 * a));
  }
  ctx.restore();

  for (let i = 0; i < 4; i++) {
    const fan = fraction(i / 4 + time * .83 + stream * .17);
    const side = i % 2 ? 1 : -1;
    const x = (pool[0] + side * fan * width * (.37 + i * .09)) * w;
    const y = bottom + fan * height * .095 - Math.sin(fan * Math.PI) * height * .078;
    glow(ctx, x, y, width * w * (.40 + fan * .50), height * (.070 + fan * .083), "#e6fbef", intensity * Math.sin(fan * Math.PI) * .40);
  }
}

function jade(ctx, w, h, t, boost, combat) {
  jadeFalls.forEach((falls, i) => waterfall(ctx, w, h, t, boost * (combat ? 1 : .83), falls, i));
  if (!combat) beam(ctx, [.125 * w,.014 * h], 1.13 + Math.sin(t * .72) * .08, h * .49, .16, "#ffe3a0", boost * .27);
  const wispTime = t * .85;
  for (const [i, [a,b,c,d]] of seeds.entries()) {
    const side = i % 2 ? 1 : -1;
    if (combat) {
      const drop = fraction(b + t * (.74 + a * .63));
      const x = (.5 + side * (.15 + c * .38) - drop * .073) * w;
      const y = (drop * 1.19 - .10) * h;
      const tipX = x - w * .007, tipY = y + h * (.013 + c * .017);
      const dropLight = ctx.createLinearGradient(x, y, tipX, tipY);
      dropLight.addColorStop(0, "#d1f3e900");
      dropLight.addColorStop(1, "#d1f3e9");
      const alpha = boost * (.19 + d * .36) * Math.sin(drop * Math.PI);
      path(ctx, [[x, y], [tipX, tipY]], dropLight, alpha, Math.max(.65, w * .00108));
    } else if (i < 26) {
      const x = (.5 + side * (.30 + a * .18) + Math.sin(wispTime * 1.55 + i) * .021) * w;
      const y = (.25 + b * .59 + Math.sin(wispTime * 1.68 + c * tau) * .045) * h;
      const pulse = (.5 + .5 * Math.sin(wispTime * 3 + i)) ** 3;
      const r = Math.max(1.4, w * (.0012 + d * .0009));
      glow(ctx, x, y, r * 5, r * 5, "#c8f48e", boost * pulse * .69);
      glow(ctx, x, y, r * 1.3, r * 1.3, "#f0ffc7", boost * pulse);
    }
  }
}

function rail(ctx, w, h, t, boost, combat) {
  const y = h * .279;
  ctx.save();
  ctx.beginPath();
  ctx.rect(.153 * w, .209 * h, .693 * w, h * .088);
  ctx.clip();
  const head = (fraction(.30 + t * (combat ? .23 : .16)) * 1.33 - .12) * w;
  const carLength = w * .093, height = h * .030;
  ctx.globalAlpha = clamp(boost * .92);
  for (let i = 0; i < 3; i++) {
    const x = head - (i + 1) * carLength;
    const cab = ctx.createLinearGradient(0, y - height, 0, y + height * .11);
    cab.addColorStop(0, "#a5e9fe"); cab.addColorStop(.32, "#374b79"); cab.addColorStop(1, "#12263d");
    ctx.fillStyle = cab;
    ctx.beginPath();
    ctx.roundRect(x, y - height, carLength - w * .004, height, [w * .005, w * (i === 0 ? .016 : .005), w * .003, w * .003]);
    ctx.fill();
    path(ctx, [[x + w * .006, y - h * .005], [x + carLength - w * .009, y - h * .005]], combat ? "#e793ff" : "#89e8ff", .70, Math.max(1, w * .0017));
    for (let pane = 0; pane < 6; pane++) {
      ctx.fillStyle = pane % 3 ? "#a4f4ff" : "#ffe8c2";
      ctx.fillRect(x + w * (.009 + pane * .0115), y - h * .020, w * .007, h * .0067);
    }
  }
  ctx.restore();
  if (head > .157 * w && head < .846 * w) glow(ctx, head - w * .007, y - h * .007, w * .054, h * .028, "#7eeeff", boost * .50);

  const [a,b,c,d] = ARENA_SKINS.rail.board;
  const corners = [a,b,c,d,a];
  for (const [i, [x,y]] of [[.264,.381],[.456,.380],[.647,.380],[.744,.381],[.085,.754],[.259,.798],[.504,.800],[.744,.801],[.916,.754]].entries()) {
    const signal = (.5 + .5 * Math.sin(t * (combat ? 5.2 : 2.7) - i * .65)) ** 2;
    glow(ctx, x * w, y * h, w * .032, h * .045, combat && i % 2 === 0 ? "#71f7ff" : "#fa8ce9", boost * (.16 + signal * (combat ? .59 : .35)));
  }
  if (combat) {
    for (let edge = 0; edge < 4; edge++) {
      const start = corners[edge], end = corners[edge + 1];
      const lead = fraction(t * .38 + edge * .275);
      const tail = Math.max(0, lead - .29);
      const [x1, y1] = [lerp(start[0],end[0],tail)*w, lerp(start[1],end[1],tail)*h];
      const [x2, y2] = [lerp(start[0],end[0],lead)*w, lerp(start[1],end[1],lead)*h];
      const trail = ctx.createLinearGradient(x1, y1, x2, y2);
      trail.addColorStop(0, "#74f9ff00"); trail.addColorStop(1, edge % 2 ? "#8bffff" : "#fac0ff");
      const alpha = boost * Math.sin(lead * Math.PI);
      path(ctx, [[x1,y1],[x2,y2]], trail, alpha * .45, Math.max(2, w * .011));
      path(ctx, [[x1,y1],[x2,y2]], trail, alpha, Math.max(1.2, w * .0031));
    }
  }
}

function rose(ctx, w, h, t, boost, combat) {
  const apertures = [[.092,.135,"#ffd5f7"],[.498,.06,"#ffd4fc"],[.925,.295,"#93dcff"]];
  for (const [i, [x,y,color]] of apertures.entries()) {
    const pulse = .55 + .45 * Math.sin(t * 1.88 + i * 1.9);
    const source = [x * w, y * h];
    const direction = 1.58 + (i - 1) * -.45 + Math.sin(t * 1.22 + i) * .15;
    glow(ctx, ...source, w * .09, h * .105, color, boost * (.18 + pulse * (combat ? .48 : .28)));
    beam(ctx, source, direction, h * (i === 1 ? .39 : .50), .19, color, boost * (.09 + pulse * (combat ? .31 : .19)));
    if (combat) beam(ctx, source, direction + .055, h * .47, .065, i % 2 ? "#ffd4ea" : "#c8faff", boost * pulse * .37);
  }
  for (const [i, [a,b,c,d]] of seeds.entries()) {
    if (!combat && i > 29) break;
    const rise = fraction(b + t * .85 * (.135 + c * .06));
    const side = i % 2 ? 1 : -1;
    const x = (.5 + side * (.275 + a * .21) + Math.sin(rise * 5 + i) * .032) * w;
    const y = (.97 - rise * (.38 + a * .42)) * h;
    const alpha = Math.sin(rise * Math.PI) * (.35 + d * .56) * boost;
    const size = Math.max(1.1, w * (.001 + c * .003));
    const color = i % 4 ? "#ffc5f2" : "#a6f8ff";
    glow(ctx, x, y, size * 3.5, size * 3.5, color, alpha * .51);
    if (i % 5 === 0) {
      path(ctx, [[x - size, y], [x + size, y]], color, alpha, Math.max(1, w * .0011));
      path(ctx, [[x, y - size * 1.56], [x, y + size * 1.56]], color, alpha, Math.max(1, w * .0011));
    }
  }
  for (const [i, [x,y,color]] of [[.044,.42,"#ff9cdb"],[.871,.397,"#ffa8d8"],[.947,.272,"#75e7f4"],[.676,.923,"#f491e4"]].entries()) {
    const pulse = .56 + .44 * Math.sin(t * 2.3 - i * 1.6);
    glow(ctx, x * w, y * h, w * .105, h * .105, color, boost * pulse * (combat ? .56 : .35));
  }
}

const atmosphere = { ember, moon, frost, dune, jade, rail, rose };

export function paintArenaAtmosphere(ctx, id, width, height, time, combat) {
  ctx.clearRect(0, 0, width, height);
  atmosphere[id]?.(ctx, width, height, time, 1, combat);
}
