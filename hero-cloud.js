import {createParticleTrigger} from "./particle-trigger.js?v=a7f28006c5";

// razbivaem siluet na polosy
function orderByBands(particles, bands) {
  particles.sort((a,b) => a.y-b.y || a.x-b.x);
  for (let band=0; band<bands; band++) {
    const start=Math.floor(band*particles.length/bands);
    const end=Math.floor((band+1)*particles.length/bands);
    const row=particles.slice(start,end).sort((a,b) => a.x-b.x || a.y-b.y);
    for (let i=0; i<row.length; i++) particles[start+i]=row[i];
  }
}

function carryScatter(from,to) {
  to.dx=from.dx;
  to.dy=from.dy;
  to.scatterVX=from.scatterVX;
  to.scatterVY=from.scatterVY;
}

function matchClouds(source,target) {
  const bands=Math.max(1, Math.round(Math.sqrt(Math.min(source.length,target.length))/2));
  orderByBands(source,bands);
  orderByBands(target,bands);
  const count=Math.max(source.length,target.length);
  const particles=[], paths=[];
  for(let i=0;i<count;i++) {
    const a=source[Math.floor(i*source.length/count)];
    const b=target[Math.floor(i*target.length/count)];
    const p={...a,touchTarget: paths.at(-1)?.b === b ? null : b};
    particles.push(p);
    paths.push({a,b,p});
  }
  return {particles,paths,target};
}

function moveCloud(morph, fraction, dt) {
  const t=fraction*fraction*(3-2*fraction);
  const bend=.16*Math.sin(Math.PI*t);
  for(const {a,b,p} of morph.paths) {
    const x=b.x-a.x, y=b.y-a.y;
    const oldX=p.x, oldY=p.y;
    p.x=a.x+x*t-y*bend;
    p.y=a.y+y*t+x*bend;
    p.pathVX=dt ? (p.x-oldX)/dt : 0;
    p.pathVY=dt ? (p.y-oldY)/dt : 0;
    if (a.opacity!==undefined) p.opacity=a.opacity+(b.opacity-a.opacity)*t;
    if (a.z!==undefined) p.z=a.z+(b.z-a.z)*t;
    p.value=a.value+(b.value-a.value)*t;
  }
}

export function createHeroCloud() {
  const trigger=createParticleTrigger();
  let cloud=[], morph=null, time=0;

  return {
    get particles() { return cloud; },
    get moving() { return Boolean(morph); },
    get locked() { return trigger.locked; },
    get ready() { return trigger.ready; },
    touch(p) {
      const target=p.touchTarget === undefined ? p : p.touchTarget;
      if (target) trigger.touch(target);
    },
    show(particles, preserveCoverage=false) {
      // The grid can change density on resize. Pair equal-mass silhouette bands
      // before replacing its particles so previously touched areas stay credited.
      const prior=morph?.target ?? cloud;
      const touched=[];
      if (preserveCoverage && prior.length && particles.length && !trigger.locked) {
        const bands=Math.max(1,Math.round(Math.sqrt(Math.min(prior.length,particles.length))/2));
        orderByBands(prior,bands);
        orderByBands(particles,bands);
        for (let i=0;i<particles.length;i++) {
          const previous=prior[Math.floor((i+.5)*prior.length/particles.length)];
          if (trigger.hasTouched(previous)) touched.push(particles[i]);
        }
      }
      cloud=particles;
      morph=null;
      trigger.arm(particles);
      for (const p of touched) trigger.touch(p);
    },
    change(target,reduced) {
      trigger.lock(target);
      time=0;
      morph=reduced ? null : matchClouds(cloud,target);
      cloud=morph ? morph.particles : target;
    },
    advance(dt,reduced) {
      if (!morph) return cloud;
      time+=dt;
      if (time>=1.05 || reduced) {
        for (const {p,b} of morph.paths) {
          if (p.touchTarget && !reduced) carryScatter(p,b);
        }
        cloud=morph.target;
        morph=null;
      } else {
        moveCloud(morph,time/1.05,dt);
      }
      return cloud;
    },
    unlock(font) {
      if (!trigger.locked) return false;
      const tolerance=font*.335;
      let settled=0;
      for (const p of cloud) {
        const target=morph ? p.touchTarget : p;
        if (!target) continue;
        const dx=p.x+p.dx-target.x, dy=p.y+p.dy-target.y;
        const vx=(morph ? p.pathVX || 0 : 0)+(p.scatterVX || 0);
        const vy=(morph ? p.pathVY || 0 : 0)+(p.scatterVY || 0);
        if (dx*dx+dy*dy<=tolerance*tolerance && vx*vx+vy*vy<=(font*2)**2) settled++;
      }
      return trigger.unlockIfSettled(settled);
    }
  };
}
