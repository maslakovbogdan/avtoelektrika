import {createGlyphAtlas, drawGlyphs} from "./mining-surface.js?v=853f70abf0";
import {createHeroScatter} from "./hero-scatter.js?v=9c26599d4b";
import {createHeroCloud} from "./hero-cloud.js?v=d416eac3dc";
import {loadInstrumentPhotos, sampleInstrument} from "./instrument-photos.js?v=52c3d9c018";

export async function mountInstrumentDemo(canvas) {
  const ctx=canvas.getContext("2d");
  if (!ctx) return;
  const instruments=await loadInstrumentPhotos();
  const dialog=canvas.closest("dialog");
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const scene=createHeroCloud();
  let visible=false, frame=0, idleTimer=0, last=0, elapsed=0;
  let width=0, height=0, dpr=0, font, sheet;
  let index=0;

  function canPaint() {
    return visible && dialog.open && !document.hidden;
  }
  function wake() {
    clearTimeout(idleTimer);
    if (!frame && canPaint()) frame=requestAnimationFrame(paint);
  }
  const field=createHeroScatter(canvas,wake,canPaint,{local:true,onTouch:scene.touch});

  function paint(time) {
    frame=0;
    if (!canPaint()) return;
    const w=canvas.clientWidth, h=canvas.clientHeight, ratio=Math.min(devicePixelRatio || 1,2);
    if (!w || !h) return;
    const seconds=last ? Math.max(0,(time-last)/1000) : 0;
    const dt=Math.min(.05,seconds);
    last=time;
    if (!reduced.matches) elapsed+=seconds;
    if (width!==w || height!==h || dpr!==ratio) {
      width=w; height=h; dpr=ratio;
      canvas.width=Math.round(width*dpr);
      canvas.height=Math.round(height*dpr);
      font=Math.max(2.85,Math.min(7,Math.min(width,height)*.0102));
      sheet=createGlyphAtlas(font,dpr,true);
      scene.show(sampleInstrument(instruments[index].image,width,height,font),true);
      canvas.setAttribute("aria-label",instruments[index].ariaLabel);
      field.resetInput();
    }

    scene.advance(dt,reduced.matches);
    const moving=field.update(dt,scene.particles);
    if (scene.unlock(font)) field.resetInput();
    if (instruments.length>1 && scene.ready) {
      index=(index+1)%instruments.length;
      scene.change(sampleInstrument(instruments[index].image,width,height,font),reduced.matches);
      canvas.setAttribute("aria-label",instruments[index].ariaLabel);
      field.resetInput();
    }
    ctx.clearRect(0,0,canvas.width,canvas.height);
    drawGlyphs(ctx,sheet,scene.particles,elapsed,font,dpr);
    if (moving || scene.moving || scene.locked) wake();
    else if (!reduced.matches) idleTimer=setTimeout(wake,130);
  }

  function refreshVisibility() {
    if (canPaint()) {
      wake();
      return;
    }
    cancelAnimationFrame(frame);
    clearTimeout(idleTimer);
    frame=0; last=0;
    field.resetInput();
  }
  new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    refreshVisibility();
  }).observe(canvas);
  new ResizeObserver(wake).observe(canvas);
  document.addEventListener("visibilitychange",refreshVisibility);
  dialog.addEventListener("toggle",refreshVisibility);
}
