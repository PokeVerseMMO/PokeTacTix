// Material motion, in a coordinate system 96 pixels wide per bench slot.
export const BENCH_LANDING_MS = 920;

const wrap = value => value - Math.floor(value);
const turn = Math.PI * 2;
const crest = value => Math.sin(Math.PI * value);

function trace(ctx, points, close = false) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  if (close) ctx.closePath();
}

function disk(ctx, x, y, r, color, alpha) {
  ctx.globalAlpha = Math.max(0, alpha);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, turn);
  ctx.fill();
}

function glint(ctx, x, y, r, color, alpha) {
  ctx.globalAlpha = Math.max(0, alpha);
  ctx.fillStyle = color;
  trace(ctx, [[x, y - r], [x + r * .22, y - r * .20], [x + r, y], [x + r * .22, y + r * .20],
    [x, y + r], [x - r * .22, y + r * .20], [x - r, y], [x - r * .22, y - r * .20]], true);
  ctx.fill();
}

function wash(ctx, x, y, width, height, tint, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, height / width);
  const fill = ctx.createRadialGradient(0, 0, 0, 0, 0, width);
  fill.addColorStop(0, tint);
  fill.addColorStop(1, "transparent");
  ctx.globalAlpha = Math.max(0, alpha);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(0, 0, width, 0, turn);
  ctx.fill();
  ctx.restore();
}

const materials = {
  verdant(ctx, time, seed, lift) {
    const gust = wrap(time*.33 + seed*.47);
    wash(ctx, -21+57*gust, 3, 22, 8, '#ffd4bf', .14*crest(gust));
    for (let i = 0; i < 5; i++) {
      const p=wrap(time*(.55+i*.035)+i*.29+seed*.20);
      const x=-32+p*62+i*.9, y=-3-Math.sin(p*Math.PI)*(12+i*4+9*lift);
      const scale=.59+Math.sin(time*4+i)*.30;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(i + 4 * p);
      ctx.scale(1.22, scale * 1.22);
      ctx.globalAlpha=crest(p)*(.60+.31*lift);
      ctx.fillStyle=i%2?'#ffcee1':'#f693bc';
      ctx.beginPath();
      ctx.moveTo(-2.7, 0);
      ctx.bezierCurveTo(-.9, -2.3, 1, -2.8, 2.6, -.5);
      ctx.quadraticCurveTo(1.5, .2, 2.7, .6);
      ctx.quadraticCurveTo(.2, 2.9, -2.7, 0);
      ctx.fill();
      ctx.restore();
    }
  },
  ember(ctx,time,seed,lift) {
    const pulse = .5+.5*Math.sin(time*2.9+seed*1.8);
    const sign = seed%2 ? -1 : 1;
    const seam = [[sign*34,5],[sign*24,1],[sign*18,2],[sign*14,-4],[sign*3,-8],[sign*-5,-11]];
    ctx.lineJoin='round';
    wash(ctx,sign*24,2,22,9,'#f55f26',.17+pulse*.34+lift*.31);
    trace(ctx, seam);
    ctx.globalAlpha = .2 + pulse * .30 + lift * .25;
    ctx.strokeStyle = "#e65227";
    ctx.lineWidth = 4;
    ctx.stroke();
    trace(ctx, seam.slice(0, 5));
    ctx.globalAlpha = .24 + pulse * .59;
    ctx.strokeStyle = "#ffba76";
    ctx.lineWidth = 1.1;
    ctx.stroke();
    for (let i = 0; i < 5; i++) {
      const p=wrap(time*(.63+i*.09)+seed*.17+i*.26);
      disk(ctx,sign*(16+i*3)+p*(i-2)*5,2-p*(19+i*6),1.4+(i%2)*.45,'#ffb373',crest(p)*(.57+.40*lift));
    }
  },
  moon(ctx,time,seed,lift) {
    const sweep=time*1.65+seed*.72;
    ctx.globalAlpha = .57 + lift * .35;
    ctx.strokeStyle = "#f3d291";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 37, 10, 0, sweep, sweep + .97);
    ctx.stroke();
    const stars=[[-15,1],[-7,-4],[3,1],[13,-3],[18,2]];
    ctx.globalAlpha = .27 + .52 * lift;
    ctx.strokeStyle = "#b7d5fc";
    trace(ctx, stars);
    ctx.stroke();
    for(const [i,[x,y]] of stars.entries()) {
      const p=wrap(time*.72-i*.12+seed*.10);
      glint(ctx,x,y,1.2+2.05*crest(p),'#ffdba3',(.27+.69*crest(p)));
    }
    const shineX=Math.cos(sweep+.98)*37, shineY=Math.sin(sweep+.98)*10;
    wash(ctx,shineX,shineY,10,5,'#ffe1a5',.45+lift*.25);
    glint(ctx,shineX,shineY,3.2,'#fff2cc',.92);
  },
  frost(ctx,time,seed,lift) {
    const drift=wrap(time*.58+seed*.17);
    wash(ctx,drift*74-37,-3,22,6,'#dbf3ff',crest(drift)*(.35+lift*.42));
    for (let i = 0; i < 11; i++) {
      const p=wrap(time*(.53+i*.036)+seed*.32+i*.19);
      const y=2-(i%4)*3-crest(p)*(5+i*.65+16*lift);
      disk(ctx,-39+p*76,y,.92+(i%4)*.24,i%3?'#e8f6ff':'#b9d9ff',crest(p)*(.57+lift*.36));
    }
  },
  dune(ctx,time,seed,lift) {
    for (let i=0;i<2;i++) {
      const p=wrap(time*.42+seed*.24+i*.51);
      wash(ctx,p*74-38,-3-i*6,20,5,'#f9c980',crest(p)*(.39+.26*lift));
    }
    ctx.strokeStyle = "#f1ce88";
    ctx.lineWidth = .68;
    for (let i = 0; i < 12; i++) {
      const x=i*5.6-32, y=9+.55*Math.sin(i*.6+time*6);
      ctx.globalAlpha=.46+Math.sin(time*3+i)*.18;
      trace(ctx,[[x,y],[x+1.2*Math.sin(time*5+i*.3),y+3.5],[x+1+.9*Math.sin(time*7+i*.42),y+5.6]]);
      ctx.stroke();
    }
    for (let i = 0; i < 9; i++) {
      const p=wrap(time*(.45+i*.047)+seed*.19+i*.31);
      disk(ctx,p*72-37,-2-i%4*2-crest(p)*(6+8*lift),.92+(i%3)*.23,'#ffe4af',crest(p)*(.56+.30*lift));
    }
  },
  jade(ctx,time,seed,lift) {
    for(const [index,x] of [-29,28].entries()) {
      const fall=wrap(time*.79+seed*.22+index*.46);
      const swing=Math.sin(time*3+index*2+seed)*3;
      ctx.globalAlpha = .76;
      ctx.strokeStyle = "#617c39";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(x, 4);
      ctx.quadraticCurveTo(x + 1.8, 12, x + swing, 16);
      ctx.stroke();
      disk(ctx,x+swing,14+fall*12,1.38,'#bffade',crest(fall)*.85);
      wash(ctx,x+swing,13,5,4,'#c0f0a7',.22+lift*.21);
    }
    for (let i = 0; i < 4; i++) {
      const p=wrap(time*.52+i*.24+seed*.37), x=(i-1.5)*19+Math.sin(p*turn)*6;
      wash(ctx,x,-3-p*25,5.5,5.5,'#acda70',crest(p)*(.52+.35*lift));
      disk(ctx,x,-3-p*25,1.48,'#e4ffac',crest(p)*.89);
    }
  },
  rail(ctx,time,seed,lift,count) {
    const head=wrap(time*.40-seed/count);
    const relay=Math.exp(-((head-.50)**2)*24);
    const power=.23+relay*.67+lift*.10;
    const cyan=[[-40,0],[-37,7],[-30,9],[9,9]], pink=[[16,9],[32,9],[39,5],[41,-1]];
    for(const [points,color] of [[cyan,'#74f3ff'],[pink,'#ff87d9']]) {
      ctx.globalAlpha = power * .5;
      ctx.strokeStyle = color;
      ctx.lineWidth = 5;
      trace(ctx, points);
      ctx.stroke();
      ctx.globalAlpha = power;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    const x=-29+head*58;
    wash(ctx,x,6,13,5,head<.63?'#9bf7ff':'#ff9ddb',relay*.80+lift*.19);
    if (lift > .1) {
      ctx.globalAlpha = lift * .6;
      ctx.strokeStyle = "#9ff7ff";
      ctx.lineWidth = 1;
      ctx.strokeRect(-31, -9, 62, 16);
    }
  },
  rose(ctx,time,seed,lift) {
    const sweep=wrap(time*.48+seed*.17);
    const x=-34+sweep*68;
    const shine=crest(sweep);
    ctx.globalAlpha = shine * (.46 + lift * .43);
    ctx.fillStyle = "#fad1ff";
    trace(ctx, [[x - 8, 5], [x + 7, -8], [x + 12, -7], [x - 3, 7]], true);
    ctx.fill();
    wash(ctx,x,-1,15,6,'#f5aaff',shine*.39+lift*.2);
    for(const [i,[a,b]] of [[-36,1],[14,4],[34,-7]].entries()) {
      const p=wrap(time*.55+seed*.19+i*.34);
      glint(ctx,a,b,1.5+crest(p)*3.3,i===1?'#acfff7':'#ffe5ff',crest(p)**3*(.80+lift*.20));
    }
  },
};

export function paintBenchMotion(ctx, arena, time, { firstX, y, spacing, count, arrivals }) {
  const paintSlot = materials[arena];
  if (!paintSlot) return;
  const scale = spacing / 96;
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (let slot = 0; slot < count; slot++) {
    const lift = arrivals?.[slot] ?? 0;
    ctx.save();
    ctx.translate(firstX + slot * spacing, y);
    ctx.scale(scale, scale);
    paintSlot(ctx, time, slot, lift, count);
    ctx.restore();
  }
  ctx.restore();
}
