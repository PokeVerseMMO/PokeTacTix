// Deployment artwork shared by the loadout preview and the match renderer.
import { paintEmberglassGround } from "./emberglass-ground.js?v=2";

const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const ease = t => 1 - (1 - clamp(t)) ** 3;
const mix = (a, b, t) => a + (b - a) * t;

function ellipse(g, x, y, rx, ry) {
  g.beginPath(); g.ellipse(x,y,rx,ry,0,0,Math.PI*2);
}
function line(g, x, y, endX, endY) {
  g.beginPath(); g.moveTo(x,y); g.lineTo(endX,endY); g.stroke();
}
function bloom(g, radius, color) {
  g.save(); g.scale(1,.46);
  const shine = g.createRadialGradient(0,0,0,0,0,radius);
  shine.addColorStop(0,color); shine.addColorStop(1,'transparent');
  ellipse(g,0,0,radius,radius); g.fillStyle = shine; g.fill(); g.restore();
}
function spark(g,x,y,size,color,opacity) {
  if (opacity <= 0) return;
  g.save(); g.translate(x,y); g.globalAlpha = opacity; g.fillStyle = color;
  g.beginPath(); g.moveTo(0,-size); g.lineTo(size*.29,-size*.25); g.lineTo(size,0); g.lineTo(size*.25,size*.21);
  g.lineTo(0,size); g.lineTo(-size*.29,size*.23); g.lineTo(-size,0); g.lineTo(-size*.28,-size*.26); g.closePath(); g.fill(); g.restore();
}
function capsule(g, x, y, radius, roll, opening) {
  g.save(); g.translate(x,y); g.rotate(roll); g.lineWidth = radius*.16;
  const halves = [['#fff6e5','#ff8b78','#8f2543'],['#fffef0','#dddbe1','#878ab2']];
  for (const [index,colors] of halves.entries()) {
    const top = index === 0;
    g.save();
    if (top) { g.translate(-opening*radius*.61,-opening*radius*.91); g.rotate(-opening*.56); }
    const sheen = g.createRadialGradient(-radius*.38, top ? -radius*.63 : radius*.20, 0, 0,0,radius*1.25);
    colors.forEach((color, i) => sheen.addColorStop(i/2,color));
    g.beginPath();
    g.arc(0,0,radius, top ? Math.PI : 0, top ? Math.PI*2 : Math.PI);
    g.closePath(); g.fillStyle = sheen; g.fill(); g.strokeStyle = '#392539'; g.stroke();
    g.restore();
  }
  ellipse(g,0,0,radius*.26,radius*.26); g.fillStyle = '#fbf5e8'; g.fill(); g.stroke();
  g.restore();
}
function release(g, t, radius, origin) {
  if (t < .31) {
    const f = clamp(t / .31);
    const x = mix(origin.x,0,f), y = mix(origin.y,-radius*.16,f) - Math.sin(Math.PI*f)*radius*1.95;
    g.save(); g.globalAlpha = .47*Math.sin(Math.PI*f); g.strokeStyle = '#ffe1b3'; g.lineWidth = 1.2;
    const prior = clamp(f - .13);
    line(g, mix(origin.x,0,prior), mix(origin.y,-radius*.16,prior)-Math.sin(Math.PI*prior)*radius*1.95,x,y);
    g.restore(); capsule(g,x,y,radius*.23,f*2.6-.8,0);
    return;
  }
  const q = clamp((t-.31)/.69);
  g.save(); g.globalAlpha = (1-q)**1.5; bloom(g,radius*(.52+q*.38),'#ffdca8b8');
  if (q < .48) capsule(g, -radius*.28, -radius*.10, radius*.22, -.23, ease(q*6));
  g.restore();
  for (let i=0;i<10;i++) {
    const angle = i*2.4, dist = ease(q)*(radius*(.57 + (i%4)*.12));
    spark(g,Math.cos(angle)*dist,Math.sin(angle)*dist*.47-radius*q*.44,radius*(i%3===0?.087:.039), i%2?'#fff2bf':'#ffc691', (1-q)*.87);
  }
}
function polygon(g, radius, ratio, rotation) {
  g.beginPath();
  for (let i=0; i<6; i++) {
    const angle = i*Math.PI/3 + rotation;
    const x = Math.cos(angle)*radius, y = Math.sin(angle)*radius*ratio;
    if (i) g.lineTo(x,y); else g.moveTo(x,y);
  }
  g.closePath();
}
function crest(g,t,radius) {
  const appear = ease(t/.2), decay = 1-ease((t-.58)/.42), alpha = appear*decay;
  g.save(); g.globalAlpha = alpha*.68; bloom(g,radius,'#f6c77d92');
  g.globalAlpha = alpha; g.strokeStyle = '#ffe6ad'; g.lineWidth = 1.2;
  polygon(g,radius*mix(.52,1,appear),.49,0); g.stroke();
  g.globalAlpha = alpha*.7; g.strokeStyle = '#ffd498'; g.setLineDash([radius*.11,radius*.06]);
  polygon(g,radius*.74,.47,0); g.stroke(); g.setLineDash([]);
  for (let i=0; i<6; i++) {
    const a=i*Math.PI/3;
    spark(g, Math.cos(a)*radius*.91, Math.sin(a)*radius*.45, radius*.055, '#fff4d0', alpha);
  }
  const strike = Math.sin(Math.PI*clamp((t-.18)/.58));
  for (const x of [-.52,.52]) {
    const height = radius*(.97+strike*.38);
    const wash = g.createLinearGradient(0,-height,0,0);
    wash.addColorStop(0,'#f3b97100'); wash.addColorStop(.58,'#ffdfa570'); wash.addColorStop(1,'#fff7d3dd');
    g.globalAlpha = strike*.65; g.strokeStyle = wash; g.lineWidth = 1.6;
    line(g,radius*x,-height,radius*x,0);
    spark(g,radius*x,-height*strike,radius*.063,'#fff4d1',strike*.9);
  }
  g.restore();
}
function ripples(g,t,radius) {
  g.save();
  g.globalAlpha = Math.sin(Math.PI*clamp(t))*.8;
  bloom(g,radius*(.56+t*.42),'#a3fcf7ba');
  for (let i=0; i<3; i++) {
    const q = clamp((t-i*.12)/.70);
    if (q <= 0 || q >= 1) continue;
    const r=radius*(.22+ease(q)*(.78-i*.07));
    g.globalAlpha = Math.sin(Math.PI*q)**.85;
    g.strokeStyle = i%2 ? '#c2baff' : '#c8fff3'; g.lineWidth = 1.45;
    ellipse(g,0,0,r,r*.41); g.stroke();
    g.beginPath(); g.ellipse(0,0,r*.94,r*.38,0,.13,1.47); g.strokeStyle='#7acddd'; g.stroke();
  }
  g.restore();
  const p = clamp((t-.11)/.68);
  for (let i=0; i<9; i++) {
    const a=i*2.4, r=radius*ease(p)*(.50+(i%3)*.19);
    spark(g,Math.cos(a)*r,Math.sin(a)*r*.39-Math.sin(p*Math.PI)*radius*.33, radius*.045,'#e1fff8',Math.sin(Math.PI*p)*.94);
  }
}

function trace(g, points, closed = false) {
  g.beginPath();
  g.moveTo(...points[0]);
  for (const point of points.slice(1)) g.lineTo(...point);
  if (closed) g.closePath();
}

const blossomColors = [
  ['#fff3f9', '#f6bfd3', '#c56d92'], ['#ffe8f2', '#efa5c5', '#bf638e'],
  ['#fff2e8', '#f7cac9', '#cd8997'], ['#ffeaf6', '#dca2ca', '#ae6796'],
];

function blossomPetal(g, size, [rim, face, base]) {
  g.beginPath(); g.moveTo(.05*size,.98*size);
  g.bezierCurveTo(-.61*size,.71*size,-.96*size,-.06*size,-.69*size,-.67*size);
  g.bezierCurveTo(-.53*size,-1.03*size,-.20*size,-1.02*size,0,-.73*size);
  g.bezierCurveTo(.23*size,-1.06*size,.58*size,-.99*size,.72*size,-.67*size);
  g.bezierCurveTo(.98*size,-.07*size,.61*size,.69*size,.05*size,.98*size);
  g.closePath();
  const color = g.createLinearGradient(-.4*size,-size,.33*size,size);
  color.addColorStop(0,rim); color.addColorStop(.52,face); color.addColorStop(1,base);
  g.fillStyle = color; g.fill();
  if (size >= 1.7) {
    g.beginPath(); g.moveTo(.05*size,.67*size); g.quadraticCurveTo(-.19*size,.20*size,.02*size,-.43*size);
    g.strokeStyle = '#97406559'; g.lineWidth = Math.max(.38,.20*size); g.stroke();
    g.beginPath(); g.moveTo(-.51*size,-.48*size); g.quadraticCurveTo(-.37*size,-.76*size,-.20*size,-.71*size);
    g.strokeStyle = '#fff4f4b0'; g.lineWidth = Math.max(.35,.16*size); g.stroke();
  }
}

function petals(g,t,radius) {
  g.save();
  g.globalAlpha = Math.sin(Math.PI*clamp(t/.44))*.60;
  bloom(g,radius*.76,'#ffd1e48c');
  for (let i=0; i<32; i++) {
    const wave = Math.floor(i/6), strand = i%6;
    const life = (t-wave*.061-strand*.009)/.66;
    if (life <= 0 || life >= 1) continue;
    const angle = strand*Math.PI/3+wave*.29+life*10.8;
    const depth = Math.sin(angle);
    const orbit = radius*(.37+.39*ease(life/.66)+(i%4)*.053);
    const lift = radius*life**1.17*(1.64+(i%5)*.16);
    const x = Math.cos(angle)*orbit, y = depth*orbit*.34-lift;
    const size = Math.max(1.2,radius*(.045+(i%5)*.007))*mix(.86,1.07,(depth+1)/2);
    const open = .57+.43*Math.abs(Math.cos(life*11+i*.76));
    const opacity = ease(life/.12)*(1-clamp((life-.68)/.32))*(1-clamp((t-.92)/.08));
    g.save(); g.translate(x,y); g.rotate(angle+life*.85+i*.38);
    g.globalAlpha = opacity*mix(.63,.99,(depth+1)/2);
    g.scale(open,1);
    blossomPetal(g,size,blossomColors[i%blossomColors.length]);
    g.restore();
  }
  g.restore();
}

const refractionColors = [['#a9f6ff','#4bb8e0'], ['#f4d0ff','#ac77ec']];
const refractionSprites = new WeakMap();

function makeReflections(sprite) {
  return refractionColors.map(([light,dark]) => {
    const image = document.createElement('canvas');
    image.width = sprite.width; image.height = sprite.height;
    const tint = image.getContext('2d');
    tint.drawImage(sprite,0,0);
    const gradient = tint.createLinearGradient(0,0,image.width,image.height);
    gradient.addColorStop(0,light); gradient.addColorStop(1,dark);
    tint.globalCompositeOperation = 'source-in'; tint.fillStyle = gradient;
    tint.fillRect(0,0,image.width,image.height);
    return image;
  });
}

function prism(g,t,radius,_origin,sprite,height) {
  const gather = clamp((t-.11)/.43)**1.45;
  const fade = 1-ease((t-.53)/.47), glow = ease(t/.24)*fade;
  g.save(); g.globalAlpha = glow*.76;
  bloom(g,radius*.9,'#ae8bfab3');
  if (sprite?.width && sprite.height) {
    if (!refractionSprites.has(sprite)) refractionSprites.set(sprite, makeReflections(sprite));
    const width = height*sprite.width/sprite.height;
    g.imageSmoothingEnabled = false;
    g.globalAlpha = ease(t/.14)*(1-ease((t-.40)/.17))*.76;
    for (const [i, image] of refractionSprites.get(sprite).entries()) {
      const side = i === 0 ? -1 : 1, spread = radius*(1-gather);
      const dx = side*spread*.92, dy = -spread*(i === 0 ? .28 : .13);
      g.shadowColor = refractionColors[i][0]; g.shadowBlur = radius*.14;
      g.drawImage(image, dx-width/2, dy-height, width, height);
    }
    g.shadowBlur = 0;
  }

  // Facets drift inward with the reflections, then scatter at the merge.
  for (let i=0; i<12; i++) {
    const turn = i*2.399+t*2.5;
    const release = ease((t-.49)/.51);
    const dist = radius*((1-gather)*(.71+(i%4)*.10) + release*(.48+(i%5)*.10));
    const x = Math.cos(turn)*dist, y = Math.sin(turn)*dist*.51-radius*(.16+(i%6)*.13)*(1-release*.7);
    const size = radius*(.045+(i%3)*.018);
    const ink = refractionColors[i%2][0];
    g.globalAlpha = glow*(.5+(i%4)*.14);
    trace(g,[[x,y-size],[x+size*.52,y],[x,y+size],[x-size*.52,y]],true);
    g.fillStyle = ink; g.fill();
  }
  spark(g,0,-radius*.36,radius*.21,'#fff1fb', Math.sin(Math.PI*clamp((t-.43)/.34))*.91);
  g.restore();
}

const emberImpact = .35;

function impactDebris(g, impact, radius, ground) {
  // Dust travels along the floor; heavier chipped rock lifts briefly and drops.
  for (let i = 0; i < 9; i++) {
    const p = clamp((impact - (i % 3) * .025) / .48);
    if (p <= 0 || p >= 1) continue;
    const angle = i * 2.399 + .42;
    const travel = radius * (.31 + ease(p) * (.77 + (i % 4) * .13));
    const x = Math.cos(angle) * travel, y = Math.sin(angle) * travel * .39;
    g.save();
    g.translate(x, y - radius * p * .12);
    g.globalAlpha = Math.sin(Math.PI * p) * (.20 + (i % 3) * .037);
    bloom(g, radius * (.12 + p * .22), '#d9d4ce84');
    g.restore();

    const stone = clamp((impact - (i % 4) * .019) / .39);
    if (stone <= 0 || stone >= 1) continue;
    const rise = radius * Math.sin(stone * Math.PI) * (.30 + i % 4 * .12);
    const size = Math.max(.9, radius * (.039 + i % 4 * .014));
    g.save();
    g.translate(x * .83, y * .83 - rise);
    g.rotate(angle + stone * 3.1);
    g.globalAlpha = 1 - ease((stone - .64) / .36);
    trace(g, [[-size,-size*.36],[size*.31,-size*.78],[size,size*.17],[size*.24,size*.74],[-size*.62,size*.5]], true);
    g.clip();
    if (ground) {
      const sx = ground.width * (.34 + i * .03);
      const sy = ground.height * (.38 + (i % 4) * .05);
      g.drawImage(ground, sx, sy, ground.width * .12, ground.height * .18, -size, -size, size * 2, size * 2);
      g.fillStyle = '#16121d35';
    } else g.fillStyle = '#2d26396a';
    g.fillRect(-size, -size, size * 2, size * 2);
    g.restore();
  }
}

function emberglass(g,t,radius,_origin,_sprite,_height,ground) {
  g.save();
  if (t < emberImpact) {
    const falling = clamp(t/emberImpact);
    const shadow = radius*mix(.20,.45,falling);
    g.globalAlpha = ease(t/.17)*mix(.26,.66,falling);
    bloom(g,shadow,'#17131bcf');
    g.restore();
    return;
  }

  const impact = (t-emberImpact)/(1-emberImpact);
  paintEmberglassGround(g, impact, radius, ground);
  impactDebris(g, impact, radius, ground);
  g.restore();
}

const constellation = [[-.84,.06],[-.59,-.19],[-.22,.29],[.16,.35],[.36,.13],[.73,.23],[.84,-.08]];

function starlight(g,t,radius) {
  const fall = clamp(t/.35), arrive = ease((t-.27)/.17), fade = 1-ease((t-.69)/.31);
  if (t < .53) {
    const leadX = mix(-.90,-.06,fall)*radius;
    const leadY = mix(-2.03,-.18,fall**1.25)*radius;
    const tailX = leadX-radius*.4, tailY = leadY-radius*.88;
    const trail = g.createLinearGradient(tailX,tailY,leadX,leadY);
    trail.addColorStop(0,'#8e86fc00'); trail.addColorStop(.72,'#beafff9a'); trail.addColorStop(1,'#fff0dd');
    const alpha = ease(t/.13)*(1-ease((t-.35)/.18));
    g.save(); g.globalAlpha = alpha;
    g.strokeStyle = trail; g.lineWidth = radius*.09; g.lineCap = 'round'; line(g,tailX,tailY,leadX,leadY);
    spark(g,leadX,leadY,radius*.14,'#fff1db',alpha);
    for (let i=0;i<5;i++) spark(g,mix(leadX,tailX,i*.16),mix(leadY,tailY,i*.15)+radius*.13*Math.sin(i*3+t*8),radius*.038,'#dfc5ff',alpha*(1-i*.14));
    g.restore();
  }

  g.save(); g.globalAlpha = arrive*fade*.76; bloom(g,radius*.88,'#9d83db99');
  const end = ease((t-.30)/.41)*(constellation.length-1);
  for (let i=0;i<constellation.length;i++) {
    const [x,y] = constellation[i].map(coord=>coord*radius);
    if (i < end && i < constellation.length-1) {
      const [ex,ey] = constellation[i+1].map(coord=>coord*radius);
      const progress = clamp(end-i);
      g.globalAlpha = arrive*fade*.78; g.strokeStyle = '#ceb4ff'; g.lineWidth = 1.25;
      line(g,x,y,mix(x,ex,progress),mix(y,ey,progress));
    }
    const lit = clamp(end-i+.48) * arrive * fade;
    spark(g,x,y,radius*(i%3===0 ? .115 : .069),'#fff0dc',lit);
  }
  g.restore();
}

export const DEFAULT_DEPLOYMENT = "classic";

export const DEPLOYMENT_STYLES = Object.freeze({
  classic: { name: "Classic", description: "The standard bench-to-board placement." },
  release: { name: "Apricorn Release", description: "A Poké Ball arcs onto the hex and springs open.", draw: release, duration: 1070, reveal: .39 },
  crest: { name: "Crestfall", description: "A champagne-gold league seal lights up beneath the Pokémon.", draw: crest, duration: 980, reveal: .30 },
  ripples: { name: "Moonwake Ripple", description: "Blue ripples and droplets spread across the hex.", draw: ripples, duration: 1100, reveal: .27 },
  petals: { name: "Petal Vortex", description: "Cherry blossom petals spiral upward from the hex around the arriving Pokémon.", draw: petals, duration: 1380, reveal: .36 },
  prism: { name: "Prism Refraction", description: "Cyan and violet reflections converge and scatter into shards of light.", draw: prism, duration: 1190, reveal: .36 },
  embers: { name: "Emberglass Landing", description: "The Pokémon’s impact cracks the arena floor beneath it.", draw: emberglass, duration: 1200, reveal: 0 },
  stars: { name: "Constellation Drop", description: "A falling star traces a constellation at the Pokémon’s feet.", draw: starlight, duration: 1200, reveal: .36 },
});

export const normalizeDeployment = id => Object.hasOwn(DEPLOYMENT_STYLES, id) ? id : DEFAULT_DEPLOYMENT;

export function deploymentPose(id, t) {
  if (id !== "embers") {
    const reveal = DEPLOYMENT_STYLES[id].reveal ?? .18;
    const appear = ease((t-reveal)/.20);
    const scale = .85+.15*appear;
    return { rise: -.16*(1-appear), spread: scale, squash: scale, opacity: appear, airborne: false };
  }
  const descent = clamp(t/emberImpact);
  const contact = t-emberImpact;
  const squash = contact < 0 ? 0 : 1-ease(contact/.15);
  const recoil = Math.sin(Math.PI*clamp((contact-.025)/.18));
  return {
    rise: 1.56*(1-descent**2)+.1*recoil,
    spread: 1+.12*squash,
    squash: 1-.17*squash+.05*recoil,
    opacity: ease(t/.14),
    airborne: contact < 0,
  };
}

export function paintDeployment(ctx, id, progress, { point, origin, radius, sprite, spriteHeight, ground }) {
  ctx.save();
  ctx.translate(point.x, point.y);
  DEPLOYMENT_STYLES[id].draw?.(ctx, progress, radius, { x: origin.x-point.x, y: origin.y-point.y }, sprite, spriteHeight, ground);
  ctx.restore();
}
