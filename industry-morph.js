// ishchem paru v novom siluete
function surfacePoints(cloud) {
  const points = [];
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const p of cloud) {
    if (p.opacity === 0) continue;
    const point = {x:p.x, y:p.y, z:p.z ?? 0, seed:p.seed, value:p.value, opacity:p.opacity ?? 1};
    points.push(point);
    left = Math.min(left, p.x);
    right = Math.max(right, p.x);
    top = Math.min(top, p.y);
    bottom = Math.max(bottom, p.y);
  }
  const spanX = Math.max(1, right-left), spanY = Math.max(1, bottom-top);
  for (const point of points) {
    point.u = (point.x-left)/spanX;
    point.v = (point.y-top)/spanY;
  }
  return points;
}

// snachala svoja kletka, potom sosedi
function makeGrid(points, side) {
  const cells = new Array(side*side);
  for (const point of points) {
    const col = Math.min(side-1, Math.floor(point.u*side));
    const row = Math.min(side-1, Math.floor(point.v*side));
    const id = row*side+col;
    const cell = cells[id] ??= {points:[], anchor:point};
    cell.points.push(point);
  }
  return cells;
}

function takeClosest(point, pool) {
  let nearest = pool.length-1, best = Infinity;
  for (let i=nearest; i>=Math.max(0,pool.length-8); i--) {
    const candidate = pool[i];
    const du = point.u-candidate.u, dv = point.v-candidate.v;
    const distance = du*du + dv*dv;
    if (distance < best) { best=distance; nearest=i; }
  }
  const chosen = pool[nearest];
  pool[nearest] = pool[pool.length-1];
  pool.pop();
  return chosen;
}

function patch(cells, id, side, point, forPair) {
  const row = Math.floor(id/side), col = id%side;
  let best = Infinity, chosen;
  for (let y=Math.max(0,row-1); y<=Math.min(side-1,row+1); y++) {
    for (let x=Math.max(0,col-1); x<=Math.min(side-1,col+1); x++) {
      const cell = cells[y*side+x];
      if (!cell || (forPair && !cell.points.length)) continue;
      const sample = forPair ? cell.points[cell.points.length-1] : cell.anchor;
      const du = point.u-sample.u, dv = point.v-sample.v;
      const distance = du*du + dv*dv;
      if (distance < best) { best=distance; chosen=cell; }
    }
  }
  return chosen;
}

function addPath(morph, a, b, fromAlpha, toAlpha, w, h) {
  const dx = b.x-a.x, dy = b.y-a.y, dz = b.z-a.z;
  const length = Math.hypot(dx,dy,dz);
  const phase = a.u*4.3 + b.v*3.1 + (a.z+b.z)/Math.max(1,h)*2;
  const radius = Math.min(length*.21, Math.min(w,h)*.085);
  const angle = Math.atan2((a.y+b.y)*.5-h*.5,(a.x+b.x)*.5-w*.5) + .36*Math.sin(phase);
  const particle = {x:a.x,y:a.y,z:a.z,dx:0,dy:0,seed:a.seed,value:a.value,opacity:fromAlpha};
  morph.particles.push(particle);
  morph.paths.push({
    particle, a, b, fromAlpha, toAlpha, dx, dy, dz,
    bowX:radius*Math.cos(angle), bowY:radius*Math.sin(angle),
    bowZ:radius*(.45+.4*Math.sin(phase)),
    delay:.07*(1+Math.sin(phase)), seedAt:.42+.16*((a.seed>>>0)%71)/70
  });
}

export function buildIndustryMorph(source, target, w, h) {
  const from = surfacePoints(source), to = surfacePoints(target);
  const side = Math.max(1,Math.min(96,Math.ceil(Math.sqrt(Math.max(from.length,to.length)/5))));
  const starts = makeGrid(from,side), ends = makeGrid(to,side);
  const morph = {particles:[],paths:[]};
  for (let id=0; id<starts.length; id++) {
    const origins = starts[id]?.points, arrivals = ends[id]?.points;
    if (!origins || !arrivals) continue;
    while (origins.length && arrivals.length) {
      const a = origins.pop(), b = takeClosest(a,arrivals);
      addPath(morph,a,b,a.opacity,b.opacity,w,h);
    }
  }
  for (let id=0; id<starts.length; id++) {
    const origins = starts[id]?.points;
    while (origins?.length) {
      const a = origins.pop();
      const cell = patch(ends,id,side,a,true);
      if (cell) {
        const b = takeClosest(a,cell.points);
        addPath(morph,a,b,a.opacity,b.opacity,w,h);
      } else {
        const neighbour = patch(ends,id,side,a,false)?.anchor ?? a;
        addPath(morph,a,neighbour,a.opacity,0,w,h);
      }
    }
  }
  for (let id=0; id<ends.length; id++) {
    const arrivals = ends[id]?.points;
    while (arrivals?.length) {
      const b = arrivals.pop();
      const neighbour = patch(starts,id,side,b,false)?.anchor ?? b;
      addPath(morph,neighbour,b,0,b.opacity,w,h);
    }
  }
  return morph;
}

export function advanceIndustryMorph(morph, fraction) {
  const f = Math.max(0,Math.min(1,fraction));
  for (let i=0; i<morph.paths.length; i++) {
    const path = morph.paths[i], p = path.particle;
    const {a,b} = path;
    if (f === 0 || f === 1) {
      const end = f === 0 ? a : b;
      p.x=end.x; p.y=end.y; p.z=end.z; p.value=end.value; p.seed=end.seed;
      p.opacity = f === 0 ? path.fromAlpha : path.toAlpha;
      continue;
    }
    const local = Math.max(0,Math.min(1,(f-path.delay)/(1-path.delay)));
    const t = local*local*(3-2*local);
    const arch = 4*t*(1-t);
    p.x = a.x + path.dx*t + path.bowX*arch;
    p.y = a.y + path.dy*t + path.bowY*arch;
    p.z = a.z + path.dz*t + path.bowZ*arch;
    p.value = a.value + (b.value-a.value)*t;
    p.seed = t < path.seedAt ? a.seed : b.seed;
    p.opacity = path.fromAlpha + (path.toAlpha-path.fromAlpha)*t;
  }
}
