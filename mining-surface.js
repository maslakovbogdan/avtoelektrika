import {createHeroScatter} from "./hero-scatter.js?v=a6caa07fe8";
import {advanceIndustryMorph, buildIndustryMorph} from "./industry-morph.js?v=f291821682";
import "./catalog-displays-mining.js?v=eb6d0f1839";

const meshes = new WeakMap();
const catalogPhotos = new WeakMap();
const glyphs = [".·:", ":;i", "ii!l", "ll1i", "ttfi", "ccso", "ppqb", "00O8", "##H8"];
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
const fullTurn = 2 * Math.PI;

function luminanceMap(canvas) {
  const {width,height}=canvas;
  const rgba=canvas.getContext("2d").getImageData(0,0,width,height).data;
  const values=Float32Array.from({length:width*height}, (_,i) =>
    (.25*rgba[i*4]+.62*rgba[i*4+1]+.13*rgba[i*4+2])/255);
  return {width,height,values};
}

function displayMap(item) {
  const canvas=document.createElement("canvas");
  canvas.width=192; canvas.height=96;
  const context=canvas.getContext("2d");
  if (!(window.drawRoadDisplay?.(context,item,192,96) || window.drawMiningDisplay(context,item,192,96))) return null;
  return luminanceMap(canvas);
}

function photoMap(image,crop) {
  if(!image) return null;
  const canvas=document.createElement("canvas");
  const [x,y,w,h]=crop ?? [0,0,image.naturalWidth,image.naturalHeight];
  const scale=Math.min(1,768/Math.max(w,h));
  canvas.width=Math.round(w*scale); canvas.height=Math.round(h*scale);
  canvas.getContext("2d").drawImage(image,x,y,w,h,0,0,canvas.width,canvas.height);
  return luminanceMap(canvas);
}

function assemble(item) {
  if (meshes.has(item)) return meshes.get(item);
  const coords = [], lookup = new Map(), index = [], materials = [];
  const low = [Infinity,Infinity,Infinity], high = [-Infinity,-Infinity,-Infinity];
  const textures=[];
  const photo=photoMap(item.photoSource,item.screenCrop);
  let screen;
  for (const {points, color, decal, textureRegion} of window.makeBlockGeometry(item)) {
    const ids = points.map(p => {
      const key = p.join(",");
      if (lookup.has(key)) return lookup.get(key);
      const id = coords.length;
      lookup.set(key,id);
      coords.push(...p);
      p.forEach((v,k) => { low[k]=Math.min(v,low[k]); high[k]=Math.max(v,high[k]); });
      return id;
    });
    const rgb = parseInt(color.slice(1),16);
    const tone = (.25*(rgb>>16)+.62*((rgb>>8)&255)+.13*(rgb&255))/255;
    const blankDisplay = decal === "@display" && item.displayOff;
    if (decal === "@display" && !blankDisplay) screen ??= displayMap(item);
    const map=decal==="@display" ? screen : decal==="@photo-screen" ? photo : null;
    const texture=map ? textures.push({map, region:textureRegion || [0,0,1,1]}) : 0;
    for (let k=1; k+1<ids.length; k++) {
      index.push(ids[0], ids[k], ids[k+1]);
      materials.push(blankDisplay ? -1 : tone, k===1 ? texture : -texture);
    }
  }
  const span = Math.max(...high.map((v,k) => v-low[k]));
  for (let i=0;i<coords.length;i++) coords[i]=(coords[i]-(low[i%3]+high[i%3])/2)/span;
  let radius = 0;
  for (let i=0;i<coords.length;i+=3) radius=Math.max(radius,Math.hypot(coords[i],coords[i+1],coords[i+2]));
  const heroView = item.heroView ?? (item.model === "3724 Control Unit"
    ? {yaw:.48, pitch:.29, roll:.48, lightX:.36}
    : {yaw:-.34, pitch:.21, roll:.10, lightX:-.46});
  const mesh = {radius,coords:new Float32Array(coords), index:new Uint32Array(index), materials:new Float32Array(materials), textures, heroView};
  meshes.set(item,mesh);
  return mesh;
}

function depthDelta(depth, index, current) {
  const other=depth[index];
  return Number.isFinite(other) ? other-current : 0;
}

function isRidge(depth,tone,index,current,light) {
  return current-depth[index]>.022 || light-tone[index]>.26;
}

// zadnie grani propuskaem
function project(mesh, view, width, height, stepX, stepY, mode) {
  const hero = mode === "scatter";
  const {coords, index, materials, textures} = mesh;
  const cols=Math.ceil(width/stepX), rows=Math.ceil(height/stepY);
  const depth=new Float32Array(cols*rows).fill(-Infinity), tone=new Float32Array(depth.length);
  const pos=new Float32Array(coords.length);
  const {yaw, pitch, roll=0, lightX=-.46} = hero ? mesh.heroView : view;
  const cy=Math.cos(yaw), sy=Math.sin(yaw), cp=Math.cos(pitch), sp=Math.sin(pitch);
  const availableWidth = width * (mode === "industry" ? .97 : .89);
  let scale = Math.min(availableWidth,height*.89)/(mesh.radius*2);
  const cr=Math.cos(roll), sr=Math.sin(roll);
  let leftBound=Infinity,rightBound=-Infinity,topBound=Infinity,bottomBound=-Infinity;
  for (let i=0;i<coords.length;i+=3) {
    const x=coords[i], y=coords[i+1], z=coords[i+2], rotatedZ=-sy*x+cy*z;
    const px=cy*x+sy*z, py=cp*y-sp*rotatedZ;
    pos[i]=cr*px-sr*py;
    pos[i+1]=-sr*px-cr*py;
    if(hero) {
      leftBound=Math.min(leftBound,pos[i]);rightBound=Math.max(rightBound,pos[i]);
      topBound=Math.min(topBound,pos[i+1]);bottomBound=Math.max(bottomBound,pos[i+1]);
    }
    pos[i+2]=sp*y+cp*rotatedZ;
  }
  if(hero) scale=Math.min(width*.79/(rightBound-leftBound),height*.73/(bottomBound-topBound));
  const offsetX=hero ? (rightBound+leftBound)/2 : 0, offsetY=hero ? (bottomBound+topBound)/2 : 0;
  for(let i=0;i<pos.length;i+=3) {
    pos[i]=(width/2+(pos[i]-offsetX)*scale)/stepX-.5;
    pos[i+1]=(height/2+(pos[i+1]-offsetY)*scale)/stepY-.5;
  }
  for (let i=0, m=0;i<index.length;i+=3,m+=2) {
    const a=index[i],b=index[i+1],c=index[i+2];
    const ax=pos[a], ay=pos[a+1], az=pos[a+2];
    const bx=pos[b]-ax, by=pos[b+1]-ay, bz=pos[b+2]-az;
    const cx=pos[c]-ax, dy=pos[c+1]-ay, dz=pos[c+2]-az;
    const area=bx*dy-cx*by;
    if (area>=-.00001) continue;
    const left=Math.max(0,Math.ceil(ax+Math.min(0,bx,cx))),right=Math.min(cols-1,Math.floor(ax+Math.max(0,bx,cx)));
    const top=Math.max(0,Math.ceil(ay+Math.min(0,by,dy))),bottom=Math.min(rows-1,Math.floor(ay+Math.max(0,by,dy)));
    if (left>right || top>bottom) continue;
    const nx=(bz*dy-by*dz)*stepY/scale, ny=(bz*cx-bx*dz)*stepX/scale, nz=-area*stepX*stepY/(scale*scale);
    const illumination=clamp((lightX*nx+.46*ny+.78*nz)/Math.hypot(nx,ny,nz),0,1);
    const material=materials[m], uv=materials[m+1];
    const texture=textures[Math.abs(uv)-1];
    const light=material<0 ? -1 : .085+.46*illumination+.60*material;
    for(let y=top;y<=bottom;y++) for(let x=left;x<=right;x++) {
      const u=((x-ax)*dy-(y-ay)*cx)/area, v=(bx*(y-ay)-by*(x-ax))/area;
      if(u<-.00001 || v<-.00001 || u+v>1.00001) continue;
      const at=y*cols+x,z=az+u*bz+v*dz;
      if(z+1e-7<depth[at]) continue;
      depth[at]=z;
      if(texture) {
        const {map,region:[x0,y0,w,h]}=texture;
        const tx=clamp(Math.floor(map.width*(x0+w*(uv>0?u+v:u))),0,map.width-1);
        const ty=clamp(Math.floor(map.height*(y0+h*(1-(uv>0?v:u+v)))),0,map.height-1);
        tone[at]=.12+.84*map.values[ty*map.width+tx];
      } else tone[at]=light;
    }
  }
  const particles=[];
  for(let i=0;i<depth.length;i++) {
    if(!Number.isFinite(depth[i]) || tone[i]<0) continue;
    const z=depth[i], light=tone[i];
    const ridge=isRidge(depth,tone,i-1,z,light) || isRidge(depth,tone,i-cols,z,light)
      || isRidge(depth,tone,i+1,z,light) || isRidge(depth,tone,i+cols,z,light);
    const cavity=Math.max(0, Math.min(depthDelta(depth,i-2,z),depthDelta(depth,i+2,z)),
      Math.min(depthDelta(depth,i-cols*2,z),depthDelta(depth,i+cols*2,z)));
    const shadow=Math.max(0,depthDelta(depth,i-cols-1,z)-.012,depthDelta(depth,i-2*cols-2,z)-.026);
    const value=clamp((tone[i]-.16)*1.29+(ridge ? .18 : 0)-Math.min(.32,4*cavity+1.9*shadow),0,1);
    const seed=Math.imul(i+1, 0x45d9f3b)>>>0;
    const particle={x:(i%cols+.5)*stepX,y:(Math.floor(i/cols)+.5)*stepY,dx:0,dy:0,seed,value};
    if (mode==="industry") particle.z=depth[i]*scale;
    particles.push(particle);
  }
  return particles;
}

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
    const p={...a};
    particles.push(p);
    paths.push({a,b,p});
  }
  return {particles,paths,target};
}

function moveCloud(morph, fraction) {
  const t=fraction*fraction*(3-2*fraction);
  const bend=.16*Math.sin(Math.PI*t);
  for(const {a,b,p} of morph.paths) {
    const x=b.x-a.x, y=b.y-a.y;
    p.x=a.x+x*t-y*bend;
    p.y=a.y+y*t+x*bend;
    if (a.z!==undefined) p.z=a.z+(b.z-a.z)*t;
    p.value=a.value+(b.value-a.value)*t;
  }
}

function makeFlickBurst(particles, flick, height) {
  let nearest, best=Infinity;
  for (const p of particles) {
    const distance=(p.x-flick.x)**2+(p.y-flick.y)**2;
    if(distance<best) {best=distance; nearest=p;}
  }
  const radius=clamp(height*.23,50,118);
  const reach=clamp(height*.52,115,245)*clamp((flick.speed-380)/850,0,1);
  const moves=[];
  for (const p of particles) {
    const distance=Math.hypot(p.x-nearest.x,p.y-nearest.y);
    if(distance>=radius) continue;
    const strength=reach*(1-distance/radius)**1.5;
    const spread=((p.seed%101)/100-.5)*.32;
    moves.push({p, dx:strength*(flick.ux-spread*flick.uy), dy:strength*(flick.uy+spread*flick.ux)});
  }
  return moves;
}

function reorientCloud(particles, from, to, w, h) {
  const cy=Math.cos(to.yaw-from.yaw), sy=Math.sin(to.yaw-from.yaw);
  const c0=Math.cos(from.pitch), s0=Math.sin(from.pitch);
  const c1=Math.cos(to.pitch), s1=Math.sin(to.pitch);
  for (const p of particles) {
    const x=p.x-w/2, y=h/2-p.y;
    const modelY=c0*y+s0*p.z, levelZ=c0*p.z-s0*y;
    const turnedZ=cy*levelZ-sy*x;
    p.x=w/2+cy*x+sy*levelZ;
    p.y=h/2-c1*modelY+s1*turnedZ;
    p.z=s1*modelY+c1*turnedZ;
  }
}

// odin znak na kletku
function createGlyphGrid(width,height,stepX,stepY) {
  const cols=Math.ceil(width/stepX), rows=Math.ceil(height/stepY);
  const slots=new Int32Array(cols*rows), visible=[], pool=[];
  function compose(paths, live, mix) {
    slots.fill(0);
    visible.length=0;
    for (const p of paths) {
      if (p.opacity<.025 || p.x<0 || p.y<0 || p.x>=width || p.y>=height) continue;
      const cell=Math.floor(p.y/stepY)*cols+Math.floor(p.x/stepX);
      const index=slots[cell];
      if (!index) {
        slots[cell]=visible.push(p);
      } else {
        const front=visible[index-1];
        if (p.opacity>front.opacity+.12 || (p.opacity>=front.opacity-.12 && p.z>front.z)) visible[index-1]=p;
      }
    }
    if (!live) return visible;
    for (const p of visible) p.opacity*=1-mix;
    let spare=0;
    for (const target of live) {
      const cell=Math.floor(target.y/stepY)*cols+Math.floor(target.x/stepX);
      const index=slots[cell];
      if (index) {
        const p=visible[index-1];
        p.opacity+=mix;
        const weight=mix/p.opacity;
        p.x+=(target.x-p.x)*weight;
        p.y+=(target.y-p.y)*weight;
        p.z+=(target.z-p.z)*weight;
        p.value+=(target.value-p.value)*weight;
        if (weight>=.5) p.seed=target.seed;
      } else {
        const p=pool[spare] ??= {dx:0,dy:0};
        spare++;
        p.x=target.x; p.y=target.y; p.z=target.z; p.value=target.value; p.seed=target.seed; p.opacity=mix;
        visible.push(p);
      }
    }
    return visible;
  }
  return compose;
}

const fadeSteps=12;

function atlas(font, dpr, withFades) {
  const canvas=document.createElement("canvas"), alphabet=[...new Set(glyphs.join(""))].join("");
  const tile=Math.ceil(font*1.42*dpr);
  canvas.width=tile*alphabet.length; canvas.height=tile*16;
  const ctx=canvas.getContext("2d");
  ctx.font="400 "+font*dpr+'px Consolas, "Courier New", monospace';
  ctx.textAlign="center"; ctx.textBaseline="middle";
  for(let l=0;l<16;l++) {
    const gray=Math.round(48+207*l/15);
    ctx.fillStyle="rgb("+gray+","+gray+","+gray+")";
    for(let j=0;j<alphabet.length;j++) ctx.fillText(alphabet[j],(j+.5)*tile,(l+.53)*tile);
  }
  const columns=glyphs.map(set=>Array.from(set,letter=>alphabet.indexOf(letter)));
  if (!withFades) return {canvas,tile,columns};
  const fades=document.createElement("canvas");
  fades.width=canvas.width; fades.height=canvas.height*fadeSteps;
  const tint=fades.getContext("2d");
  for (let band=0; band<fadeSteps; band++) {
    tint.globalAlpha=1-band/fadeSteps;
    tint.drawImage(canvas,0,band*canvas.height);
  }
  return {canvas:fades,tile,columns};
}

export function mountSurface(canvas, {mode="catalog", onRevolution, anchor=canvas}={}) {
  const ctx=canvas.getContext("2d");
  if(!ctx) return null;
  const hero=mode==="scatter", motion=matchMedia("(prefers-reduced-motion: reduce)");
  const industry=mode==="industry";
  const view={yaw:-.52,pitch:.25};
  const drawnView={...view};
  const turnSpeed=industry ? .24 : .10; // radians per second
  let mesh, frame=0, visible=true, dirty=true, last=0, drag, resumeAt=0, cloud=[], sheet, field;
  let previousWidth=0, previousHeight=0, ratio=0, elapsed=0, scattering=false;
  let sequence=[], index=0, onModelChange, sequenceTime=0, morph=null, transitionTime=0;
  let transitionSource=null;
  let composeGlyphs;
  let turnProgress=0, pendingFlick=null;
  let request=0;
  const period=4, duration=1.05;
  const dialog=hero ? document.getElementById("industry-detail") : null;
  dialog?.addEventListener("toggle",()=>{last=0;schedule();});
  let positionChanged=false;
  function canPaint() {
    return (visible || (hero && scattering)) && !dialog?.open && !document.hidden;
  }
  function schedule() {
    if(mesh && canPaint() && !frame) frame=requestAnimationFrame(paint);
  }

  function rotateYaw(delta, event) {
    view.yaw+=delta;
    dirty=true;
    if(!industry || !mesh || !delta) return;
    turnProgress+=delta;
    const turns=Math.trunc(turnProgress/fullTurn);
    if(!turns) return;
    turnProgress-=turns*fullTurn;

    let flick=null;
    if(event && !motion.matches) {
      const dx=event.clientX-drag.x, dy=event.clientY-drag.y;
      const ms=Math.max(1,event.timeStamp-drag.time);
      if(Math.abs(dx)*1000/ms>480) {
        const bounds=canvas.getBoundingClientRect();
        const atBoundary=1-turnProgress/delta;
        const length=Math.hypot(dx,dy);
        flick={x:drag.x+dx*atBoundary-bounds.left, y:drag.y+dy*atBoundary-bounds.top,
          ux:dx/length, uy:dy/length, speed:length*1000/ms};
      }
    }
    onRevolution?.(turns,flick);
  }

  function paint(time) {
    frame=0;
    if(!mesh || !canPaint()) { last=0; return; }
    const activeDelta=last ? (time-last)/1000 : 0;
    const dt=Math.min(activeDelta,.065);
    const interval = scattering || drag || morph ? .015 : hero ? .048 : .032;
    if(last && dt<interval && !dirty && !positionChanged) {schedule();return;}
    last=time;
    positionChanged=false;
    // razmer modeli berem iz bloka
    const w=anchor.clientWidth,h=anchor.clientHeight,dpr=Math.min(window.devicePixelRatio || 1,2);
    if(!w || !h) return;
    const outputWidth=Math.round(canvas.clientWidth*dpr), outputHeight=Math.round(canvas.clientHeight*dpr);
    if(canvas.width!==outputWidth) canvas.width=outputWidth;
    if(canvas.height!==outputHeight) canvas.height=outputHeight;
    const font=clamp(Math.min(w,h)*(hero ? .0165 : .016),7.25,10.5)*(hero ? Math.SQRT1_2 : 1);
    const resized=w!==previousWidth || h!==previousHeight || dpr!==ratio;
    if(resized) {
      previousWidth=w;previousHeight=h;ratio=dpr;
      sheet=atlas(font,dpr,industry);dirty=true;
      if (industry) composeGlyphs=createGlyphGrid(w,h,font*.67,font*.97);
    }
    if(!motion.matches) elapsed+=dt;
    const turning=!hero && !motion.matches && !drag && time>=resumeAt;
    if(turning && dt) rotateYaw(dt*turnSpeed);
    const sample=(current,pose=view)=>project(current,pose,w,h,font*.67,font*.97,mode);
    if(dirty) {
      if(transitionSource?.length && !resized && !motion.matches) {
        const startView={...drawnView};
        const arrivalView={...view,yaw:view.yaw+(turning ? duration*turnSpeed : 0)};
        const target=sample(mesh,arrivalView);
        reorientCloud(target,arrivalView,startView,w,h);
        morph=target.length ? buildIndustryMorph(transitionSource,target,w,h) : null;
        if(morph) {
          morph.view=startView;
          morph.flick=pendingFlick;
        }
        else cloud=target;
      } else if(!industry || !morph || resized || motion.matches) {
        cloud=sample(mesh);
        if(hero && morph) morph=matchClouds(cloud,sample(assemble(sequence[(index+1)%sequence.length])));
        else if(industry) morph=null;
      }
      transitionSource=null;
      pendingFlick=null;
      dirty=false;
    }
    if(visible && sequence.length>1 && !motion.matches) {
      sequenceTime+=activeDelta;
      if(!morph && sequenceTime>=period) {
        sequenceTime%=period;
        const next=sequence[(index+1)%sequence.length];
        morph=matchClouds(cloud,sample(assemble(next)));
        transitionTime=sequenceTime;
        onModelChange?.(next);
      } else if(morph) transitionTime+=activeDelta;
    }
    if(industry && morph) transitionTime+=dt;
    if(morph) {
      if(transitionTime>=duration || motion.matches) {
        if(industry) cloud=sample(mesh);
        else {
          for(const {p,b} of morph.paths) carryScatter(p,b);
          cloud=morph.target;
          index=(index+1)%sequence.length;
          mesh=assemble(sequence[index]);
        }
        morph=null;
      } else {
        const fraction=transitionTime/duration;
        if(industry) advanceIndustryMorph(morph,fraction);
        else moveCloud(morph,fraction);
        cloud=morph.particles;
        if(industry) {
          reorientCloud(cloud,morph.view,view,w,h);
          if(morph.flick) {
            morph.burst=makeFlickBurst(cloud,morph.flick,h);
            morph.flick=null;
          }
          if(morph.burst) {
            const pulse=6.75*fraction*(1-fraction)**2;
            for(const {p,dx,dy} of morph.burst) {p.x+=dx*pulse; p.y+=dy*pulse;}
          }
          let mix=0;
          if(fraction>.76) {
            const t=(fraction-.76)/.24;
            mix=t*t*(3-2*t);
            if (!morph.live || (time-morph.sampleTime>=30 && (view.yaw!==morph.sampleYaw || view.pitch!==morph.samplePitch))) {
              morph.live=sample(mesh);
              morph.sampleTime=time; morph.sampleYaw=view.yaw; morph.samplePitch=view.pitch;
            }
          }
          cloud=composeGlyphs(cloud,morph.live,mix);
        }
      }
    }
    if(industry) Object.assign(drawnView,view);
    scattering=field?.update(dt,cloud) ?? false;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    if(hero && !visible && !scattering) return;
    const origin=hero ? anchor.getBoundingClientRect() : null;
    drawGlyphs(cloud,font,dpr,origin?.left ?? 0,origin?.top ?? 0);
    if(!motion.matches || scattering) schedule();
  }
  function drawGlyphs(particles,font,dpr,left=0,top=0) {
    const {tile,columns}=sheet;
    for(const p of particles) {
      const opacity=p.opacity ?? 1;
      const fade=opacity>=1 ? 0 : Math.floor((1-opacity)*fadeSteps+(p.seed&255)/256);
      if (fade>=fadeSteps) continue;
      const band=Math.min(glyphs.length-1,Math.floor(p.value*glyphs.length));
      const set=columns[band], tick=Math.floor(elapsed*(1.6+(p.seed%13)*.14)+(p.seed%103)/103);
      const col=set[((p.seed>>>8)+tick)%set.length];
      const row=fade*16+clamp(Math.round((p.value-.09)*16),0,15);
      const x=p.dx ? p.x+Math.round(p.dx/(font*.67))*font*.67 : p.x;
      const y=p.dy ? p.y+Math.round(p.dy/(font*.97))*font*.97 : p.y;
      ctx.drawImage(sheet.canvas,col*tile,row*tile,tile,tile,
        Math.round((left+x)*dpr-tile/2),Math.round((top+y)*dpr-tile/2),tile,tile);
    }
  }
  const resize=new ResizeObserver(()=>{positionChanged=true;schedule();});
  resize.observe(canvas);
  if(anchor!==canvas) {
    resize.observe(anchor);
    window.addEventListener("scroll",()=>{positionChanged=true;schedule();},{passive:true});
  }
  new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    last=0;
    if(hero && !visible && !scattering) ctx.clearRect(0,0,canvas.width,canvas.height);
    schedule();
  }).observe(anchor);
  document.addEventListener("visibilitychange",()=>{last=0;schedule();});
  motion.addEventListener("change",()=>{last=0;schedule();});
  if(!hero) {
    canvas.addEventListener("pointerdown",e=>{
      if(!e.isPrimary || e.button!==0) return;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,time:e.timeStamp};canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove",e=>{
      if(drag?.id!==e.pointerId) return;
      const sensitivity=industry ? Math.max(.009, fullTurn/Math.max(240,canvas.clientWidth*.86)) : .009;
      view.pitch=clamp(view.pitch+(e.clientY-drag.y)*.009,-1.35,1.35);
      rotateYaw((e.clientX-drag.x)*sensitivity,e);
      drag.x=e.clientX;drag.y=e.clientY;drag.time=e.timeStamp;schedule();
    });
    canvas.addEventListener("lostpointercapture",()=>{drag=null;resumeAt=performance.now()+1400;schedule();});
    canvas.addEventListener("keydown",e=>{
      const delta={ArrowLeft:[-.12,0],ArrowRight:[.12,0],ArrowUp:[0,-.12],ArrowDown:[0,.12]}[e.key];
      if(!delta) return;
      e.preventDefault();e.stopPropagation();rotateYaw(delta[0]);view.pitch=clamp(view.pitch+delta[1],-1.35,1.35);
      resumeAt=performance.now()+1400;schedule();
    });
  }
  return {
    showSequence(items,notify) {
      if(!hero || !items.length) return;
      this.show(items[0]);
      sequence=[...items];
      onModelChange=notify;
      notify?.(items[0]);
    },
    show(item,{keepTurn=false,flick=null}={}) {
      const current=++request;
      if(!keepTurn) turnProgress=0;
      if(industry && item.screenCrop && !item.photoSource) {
        if(!catalogPhotos.has(item)) {
          const image=new Image();
          image.src=item.screenImage || item.image;
          catalogPhotos.set(item,image.decode().then(()=>({...item,photoSource:image}),()=>({...item,screenCrop:null})));
        }
        catalogPhotos.get(item).then(prepared=>{if(request===current) this.show(prepared,{keepTurn:true,flick});});
        return;
      }
      if(industry && mesh===assemble(item)) return;
      transitionSource=industry && mesh ? cloud : null;
      pendingFlick=flick;
      sequence=[];index=0;sequenceTime=0;morph=null;onModelChange=null;
      transitionTime=0;
      if(!industry || !mesh) {view.yaw=-.52;view.pitch=.25;}
      mesh=assemble(item);
      if(hero) field??=createHeroScatter(anchor,()=>{scattering=true;schedule();},canPaint);
      if(!industry || !transitionSource?.length) {
        last=0;
        resumeAt=industry ? 0 : performance.now()+1800;
      }
      dirty=true;schedule();
    },
    stop() {
      request++;
      if(drag && canvas.hasPointerCapture(drag.id)) canvas.releasePointerCapture(drag.id);
      sequence=[];morph=null;transitionSource=null;pendingFlick=null;turnProgress=0;onModelChange=null;
      field?.dispose();field=null;scattering=false;drag=null;mesh=null;cloud=[];cancelAnimationFrame(frame);frame=0;
    }
  };
}
