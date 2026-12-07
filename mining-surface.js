import {createHeroCloud} from "./hero-cloud.js?v=d416eac3dc";
import {createHeroScatter} from "./hero-scatter.js?v=9c26599d4b";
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

function boundaryFlick(trail, event, fraction, bounds) {
  const prev=trail[trail.length-1];
  const x=prev.x+(event.clientX-prev.x)*fraction;
  const y=prev.y+(event.clientY-prev.y)*fraction;
  const time=prev.time+(event.timeStamp-prev.time)*fraction;
  const cutoff=time-65;
  let older=prev, newer={x,y,time};
  for(let i=trail.length-1;i>=0;i--) {
    older=trail[i];
    if(older.time<=cutoff || i===0) break;
    newer=older;
  }
  const t=clamp((cutoff-older.time)/Math.max(.001,newer.time-older.time),0,1);
  const dx=x-(older.x+(newer.x-older.x)*t), dy=y-(older.y+(newer.y-older.y)*t);
  const ms=time-Math.max(cutoff,older.time), distance=Math.hypot(dx,dy);
  if(ms<5 || Math.abs(dx)*1000/ms<480) return null;
  const ux=dx/distance, uy=dy/distance, length=Math.min(distance,52);
  return {x:x-bounds.left,y:y-bounds.top,x0:x-bounds.left-ux*length,y0:y-bounds.top-uy*length,
    ux,uy,speed:distance*1000/ms};
}

function makeFlickBurst(particles, flick, height) {
  const dx=flick.x-flick.x0, dy=flick.y-flick.y0, length2=dx*dx+dy*dy;
  const radius=clamp(height*.095,20,48), contact=clamp(height*.016,5,8);
  const reach=clamp(height*.72,115,300)*clamp((flick.speed-360)/650,.18,1);
  let touched=false;
  const moves=[];
  for(const p of particles) {
    if((p.opacity ?? 1)<.1) continue;
    const t=clamp(((p.x-flick.x0)*dx+(p.y-flick.y0)*dy)/Math.max(.001,length2),0,1);
    const distance=Math.hypot(p.x-flick.x0-t*dx,p.y-flick.y0-t*dy);
    if(distance>radius) continue;
    if(distance<=contact) touched=true;
    const noise=(p.seed%101)/100, spread=(noise-.5)*.51;
    const strength=reach*(1-distance/radius)**.82*(.82+.30*noise);
    moves.push({p,dx:strength*(flick.ux-spread*flick.uy),dy:strength*(flick.uy+spread*flick.ux),
      delay:.055*((p.seed>>>7)%31)/30, decay:2.2+noise});
  }
  return touched ? moves : [];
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

export function createGlyphAtlas(font, dpr, withFades) {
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

export function drawGlyphs(ctx,sheet,particles,elapsed,font,dpr,left=0,top=0) {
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
  let sequence=[], index=0, onModelChange, morph=null, transitionTime=0;
  let transitionSource=null;
  let composeGlyphs;
  let turnProgress=0, pendingFlick=null;
  let request=0;
  const duration=1.05;
  const sequenceCloud=hero ? createHeroCloud() : null;
  const dialog=hero ? document.getElementById("industry-detail") : null;
  dialog?.addEventListener("toggle",()=>{last=0;schedule();});
  let positionChanged=false, newHero=false;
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

    const flick=event && !motion.matches
      ? boundaryFlick(drag.trail,event,1-turnProgress/delta,canvas.getBoundingClientRect()) : null;
    if(flick) {
      flick.source=cloud.map(p=>({...p}));
      flick.view={...drawnView};
    }
    onRevolution?.(turns,flick);
  }

  function paint(time) {
    frame=0;
    if(!mesh || !canPaint()) { last=0; return; }
    const activeDelta=last ? (time-last)/1000 : 0;
    const dt=Math.min(activeDelta,.065);
    const interval = scattering || drag || morph || sequenceCloud?.moving ? .015 : hero ? .048 : .032;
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
      sheet=createGlyphAtlas(font,dpr,industry);dirty=true;
      if (industry) composeGlyphs=createGlyphGrid(w,h,font*.67,font*.97);
    }
    if(!motion.matches) elapsed+=dt;
    const turning=!hero && !motion.matches && !drag && time>=resumeAt;
    if(turning && dt) rotateYaw(dt*turnSpeed);
    const sample=(current,pose=view)=>project(current,pose,w,h,font*.67,font*.97,mode);
    if(dirty) {
      if(transitionSource?.length && !resized && !motion.matches) {
        const startView=pendingFlick?.view ?? {...drawnView};
        const arrivalView={...view,yaw:view.yaw+(turning ? duration*turnSpeed : 0)};
        const target=sample(mesh,arrivalView);
        reorientCloud(target,arrivalView,startView,w,h);
        morph=target.length ? buildIndustryMorph(transitionSource,target,w,h) : null;
        if(morph) {
          morph.view=startView;
          if(pendingFlick) morph.burst=makeFlickBurst(morph.particles,pendingFlick,h);
        }
        else cloud=target;
      } else if(!industry || !morph || resized || motion.matches) {
        cloud=sample(mesh);
        if(hero) {
          sequenceCloud.show(cloud,!newHero);
          field?.resetInput();
          newHero=false;
        }
        else if(industry) morph=null;
      }
      transitionSource=null;
      pendingFlick=null;
      dirty=false;
    }
    if(industry && morph) transitionTime+=dt;
    if(morph) {
      if(transitionTime>=duration || motion.matches) {
        cloud=sample(mesh);
        morph=null;
      } else {
        const fraction=transitionTime/duration;
        advanceIndustryMorph(morph,fraction);
        cloud=morph.particles;
        if(industry) {
          if(morph.burst) {
            for(const {p,dx,dy,delay,decay} of morph.burst) {
              const t=clamp((fraction-delay)/(1-delay),0,1), peak=1/(1+decay);
              const pulse=t*(1-t)**decay/(peak*(1-peak)**decay);
              p.x+=dx*pulse;
              p.y+=dy*pulse;
            }
          }
          reorientCloud(cloud,morph.view,view,w,h);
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
    if(hero) {
      cloud=sequenceCloud.advance(dt,motion.matches);
      scattering=field?.update(dt,cloud) ?? false;
      if(sequenceCloud.unlock(font)) field?.resetInput();
      if(visible && sequence.length>1 && sequenceCloud.ready) {
        index=(index+1)%sequence.length;
        const next=sequence[index];
        mesh=assemble(next);
        sequenceCloud.change(sample(mesh),motion.matches);
        cloud=sequenceCloud.particles;
        onModelChange?.(next);
        field?.resetInput();
      }
    }
    ctx.clearRect(0,0,canvas.width,canvas.height);
    if(hero && !visible && !scattering) return;
    const origin=hero ? anchor.getBoundingClientRect() : null;
    drawGlyphs(ctx,sheet,cloud,elapsed,font,dpr,origin?.left ?? 0,origin?.top ?? 0);
    if(!motion.matches || scattering || sequenceCloud?.locked) schedule();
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
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,time:e.timeStamp};
      if(industry) drag.trail=[{x:drag.x,y:drag.y,time:drag.time}];
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove",e=>{
      if(drag?.id!==e.pointerId) return;
      const sensitivity=industry ? Math.max(.009, fullTurn/Math.max(240,canvas.clientWidth*.86)) : .009;
      const samples=industry ? (e.getCoalescedEvents?.() ?? []) : [];
      function move(point) {
        view.pitch=clamp(view.pitch+(point.clientY-drag.y)*.009,-1.35,1.35);
        rotateYaw((point.clientX-drag.x)*sensitivity,point);
        drag.x=point.clientX;drag.y=point.clientY;drag.time=point.timeStamp;
        if(industry) {
          drag.trail.push({x:drag.x,y:drag.y,time:drag.time});
          while(drag.trail.length>2 && drag.trail[1].time<drag.time-65) drag.trail.shift();
        }
      }
      for(const point of samples) move(point);
      const lastSample=samples[samples.length-1];
      if(!lastSample || lastSample.timeStamp!==e.timeStamp || lastSample.clientX!==e.clientX || lastSample.clientY!==e.clientY) move(e);
      schedule();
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
      transitionSource=industry && mesh ? (flick?.source ?? cloud) : null;
      pendingFlick=flick;
      sequence=[];index=0;morph=null;onModelChange=null;
      transitionTime=0;
      if(!industry || !mesh) {view.yaw=-.52;view.pitch=.25;}
      mesh=assemble(item);
      if(hero) newHero=true;
      if(hero) field??=createHeroScatter(anchor,()=>{scattering=true;schedule();},canPaint,{local:false,onTouch:sequenceCloud.touch});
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
