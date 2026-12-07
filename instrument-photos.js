export function sampleInstrument(image, width, height, font) {
  const stepX=font*.67, stepY=font*.97;
  const cols=Math.ceil(width/stepX), rows=Math.ceil(height/stepY);
  const scale=Math.min(width*.88/image.naturalWidth,height*.84/image.naturalHeight);
  const w=image.naturalWidth*scale, h=image.naturalHeight*scale;
  const sampler=document.createElement("canvas");
  sampler.width=cols;
  sampler.height=rows;
  const ctx=sampler.getContext("2d",{willReadFrequently:true});
  ctx.imageSmoothingQuality="high";
  ctx.drawImage(image,(width-w)/(2*stepX),(height-h)/(2*stepY),w/stepX,h/stepY);
  const pixels=ctx.getImageData(0,0,cols,rows).data;
  const tone=new Float32Array(cols*rows);
  for (let i=0; i<tone.length; i++) {
    const at=i*4;
    const r=pixels[at], g=pixels[at+1], b=pixels[at+2];
    // Keep colored traces and sockets distinguishable in a monochrome glyph.
    const light=(.8*(.299*r+.587*g+.114*b)+.2*Math.max(r,g,b))/255;
    tone[i]=Math.sqrt(light);
  }
  const cloud=[];
  for (let i=0; i<tone.length; i++) {
    const alpha=pixels[i*4+3]/255;
    if (alpha<.15) continue;
    const neighbors=(tone[i-1]+tone[i+1]+tone[i-cols]+tone[i+cols])*.25;
    const detail=tone[i]-neighbors;
    const rim=Math.min(pixels[(i-1)*4+3],pixels[(i+1)*4+3],pixels[(i-cols)*4+3],pixels[(i+cols)*4+3])<90;
    const value=Math.min(1,Math.max(rim ? .62 : .18,.21+.79*tone[i]+detail*1.1));
    cloud.push({x:(i%cols+.5)*stepX,y:(Math.floor(i/cols)+.5)*stepY,
      dx:0,dy:0,value,opacity:alpha,seed:Math.imul(i+1,0x45d9f3b)>>>0});
  }
  return cloud;
}

const instruments=[
  ["./img/instruments/scope.webp?v=c76b6498a5","Осциллограф RIGOL DS1054Z"],
  ["./img/instruments/meter.webp?v=dbeb7634b0","Мультиметр UNI-T UT139C"],
  ["./img/instruments/supply.webp?v=92b590c19d","Лабораторный блок питания WANPTEK DPS305U"],
  ["./img/instruments/can.webp?v=d781695d45","USB–CAN-адаптер PEAK PCAN-USB IPEH-002021"],
  ["./img/instruments/programmer.webp?v=82e22e12f1","Аппаратный программатор XGecu T48"],
  ["./img/instruments/station.webp?v=681488776f","Паяльная станция с термофеном LUKEY 702"]
];

export async function loadInstrumentPhotos() {
  const loaded=await Promise.allSettled(instruments.map(async ([file,ariaLabel])=>{
    const image=new Image();
    image.src=new URL(file,import.meta.url).href;
    await image.decode();
    return {image,ariaLabel};
  }));
  const photos=loaded.filter(entry=>entry.status==="fulfilled").map(entry=>entry.value);
  if (!photos.length) throw new Error("Не загрузились фотографии приборов");
  return photos;
}
