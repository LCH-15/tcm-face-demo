/* Face extraction + color math + alignment + scan overlay */
const offscreen=document.createElement('canvas');offscreen.width=640;offscreen.height=480;
const offCtx=offscreen.getContext('2d');
let blinkCount=0,blinkInProgress=false,_alignStart=null;

const faceData={detected:false,landmarks:null,brightness:.5,hue:0,saturation:.5,symmetry:.8,
  axisX:0,axisY:0,blinkFrequency:.5,lipRedness:.5,
  cheekDeltaA:0,cheekDeltaL:0,lipDeltaL:0,lipDeltaB:0,
  probes:{foreheadA:.5,eyeL:.5,blinkB:.5,cheekL:.5,noseB:.5,lipA:.5},
  probeFlags:{foreheadA:false,eyeL:false,blinkB:false,cheekL:false,noseB:false,lipA:false},
  quadrant:null,identity:'',identityCode:''};
let prescriptionData={};

function _sampleRGB(lm,idx){
  const px=Math.floor(lm[idx].x*640),py=Math.floor(lm[idx].y*480);
  let r=0,g=0,b=0,n=0;
  for(let dx=-4;dx<=4;dx++)for(let dy=-4;dy<=4;dy++){
    const d=offCtx.getImageData(Math.max(0,Math.min(639,px+dx)),Math.max(0,Math.min(479,py+dy)),1,1).data;
    r+=d[0];g+=d[1];b+=d[2];n++;}
  return{r:r/n/255,g:g/n/255,b:b/n/255};
}
function _rgbToLab(r,g,b){
  const lin=v=>v>.04045?Math.pow((v+.055)/1.055,2.4):v/12.92;
  r=lin(r);g=lin(g);b=lin(b);
  const X=(r*.4124564+g*.3575761+b*.1804375)/.95047;
  const Y=(r*.2126729+g*.7151522+b*.0721750);
  const Z=(r*.0193339+g*.1191920+b*.9503041)/1.08883;
  const f=t=>t>.008856?Math.cbrt(t):7.787*t+16/116;
  return{L:Math.max(0,Math.min(1,(116*f(Y)-16)/100)),
    a:Math.max(0,Math.min(1,(500*(f(X)-f(Y))+128)/256)),
    b:Math.max(0,Math.min(1,(200*(f(Y)-f(Z))+128)/256))};
}
function _rgbToHsv(r,g,b){
  const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
  let h=0,s=max?d/max:0,v=max;
  if(d){if(max===r)h=((g-b)/d+(g<b?6:0))/6;else if(max===g)h=((b-r)/d+2)/6;else h=((r-g)/d+4)/6;}
  return{h:h*360,s,v};
}
function _sampleLab(lm,idx,radius){
  const px=Math.floor(lm[idx].x*640),py=Math.floor(lm[idx].y*480);
  let r=0,g=0,b=0,n=0;
  for(let dx=-radius;dx<=radius;dx+=3)for(let dy=-radius;dy<=radius;dy+=3){
    const d=offCtx.getImageData(Math.max(0,Math.min(639,px+dx)),Math.max(0,Math.min(479,py+dy)),1,1).data;
    r+=d[0];g+=d[1];b+=d[2];n++;}
  return _rgbToLab(r/n/255,g/n/255,b/n/255);
}
function _avgLab(lm,idxs,r){
  let L=0,a=0,b=0;
  idxs.forEach(i=>{const l=_sampleLab(lm,i,r);L+=l.L;a+=l.a;b+=l.b;});
  const n=idxs.length;return{L:L/n,a:a/n,b:b/n};
}
function _calculateEAR(lm){
  function ear6(i1,i2,i3,i4,i5,i6){
    const d=(a,b)=>Math.hypot(lm[a].x-lm[b].x,lm[a].y-lm[b].y);
    return(d(i2,i6)+d(i3,i5))/(2*d(i1,i4)+1e-6);}
  return(ear6(33,160,158,133,153,144)+ear6(362,385,387,263,373,380))/2;
}
function extractFaceParams(image,lm){
  offCtx.drawImage(image,0,0,640,480);
  const lcRGB=_sampleRGB(lm,234),rcRGB=_sampleRGB(lm,454);
  const avgR=(lcRGB.r+rcRGB.r)/2,avgG=(lcRGB.g+rcRGB.g)/2,avgB=(lcRGB.b+rcRGB.b)/2;
  const hsv=_rgbToHsv(avgR,avgG,avgB);
  faceData.brightness=hsv.v;faceData.hue=hsv.h;faceData.saturation=hsv.s;
  const diff=Math.abs(lcRGB.r-rcRGB.r)+Math.abs(lcRGB.g-rcRGB.g)+Math.abs(lcRGB.b-rcRGB.b);
  faceData.symmetry=1-Math.min(diff/.8,1);
  const foreLab=_avgLab(lm,[9,151],10);
  faceData.probes.foreheadA=foreLab.a;faceData.probeFlags.foreheadA=foreLab.a>.58;
  const eyeLab=_avgLab(lm,[145,374],8);
  faceData.probes.eyeL=1-eyeLab.L;faceData.probeFlags.eyeL=faceData.probes.eyeL>.55;
  const cheekLab=_avgLab(lm,[205,207,425,427],12);
  faceData.probes.cheekL=cheekLab.L;faceData.probeFlags.cheekL=cheekLab.L<.42;
  const noseLab=_avgLab(lm,[1,4],8);
  faceData.probes.noseB=noseLab.b;faceData.probeFlags.noseB=noseLab.b>.56;
  const lipLab=_avgLab(lm,[13,14],8);
  faceData.probes.lipA=lipLab.a;faceData.probeFlags.lipA=lipLab.a>.62;
  /* Delta calculations: zone vs forehead baseline (standard Lab scale) */
  faceData.cheekDeltaA=(cheekLab.a-foreLab.a)*256;
  faceData.cheekDeltaL=(cheekLab.L-foreLab.L)*100;
  faceData.lipDeltaL=(lipLab.L-foreLab.L)*100;
  faceData.lipDeltaB=(lipLab.b-foreLab.b)*256;
  const ear=_calculateEAR(lm);
  if(ear<.20&&!blinkInProgress){blinkCount++;blinkInProgress=true;}
  else if(ear>=.25){blinkInProgress=false;}
  const l1=_sampleRGB(lm,13),l2=_sampleRGB(lm,14),l3=_sampleRGB(lm,61),l4=_sampleRGB(lm,291);
  const lR=(l1.r+l2.r+l3.r+l4.r)/4,lG=(l1.g+l2.g+l3.g+l4.g)/4,lB=(l1.b+l2.b+l3.b+l4.b)/4;
  faceData.lipRedness=Math.max(0,Math.min(1,lR*2-lG-lB));
}

function _isFaceAligned(lm){
  if(!lm)return false;
  const sc=document.getElementById('scan-canvas');
  const W=sc.width,H=sc.height;
  const nose=lm[1];if(!nose)return false;
  const nx=(1-nose.x)*W,ny=nose.y*H;
  if(Math.abs(nx-W*.50)>W*.18)return false;
  if(ny<H*.30||ny>H*.62)return false;
  const lc=lm[234],rc=lm[454];
  if(!lc||!rc)return false;
  if(Math.abs(lc.x-rc.x)*W<W*.16)return false;
  return true;
}
function _drawFaceGuide(lm){
  const sc=document.getElementById('scan-canvas');
  const ctx=sc.getContext('2d');
  const W=sc.width,H=sc.height;ctx.clearRect(0,0,W,H);
  const aligned=lm?_isFaceAligned(lm):false;
  const holdProg=(aligned&&_alignStart)?Math.min((Date.now()-_alignStart)/ALIGN_HOLD,1):0;
  if(holdProg>0){
    /* Draw progress arc along left side matching SVG arc shape */
    const lx=W*.20,ty=H*.02,by=H*.98,lcx=W*(-.07),mcy=H*.50;
    ctx.save();
    ctx.strokeStyle='#FF2020';ctx.lineWidth=3;ctx.shadowColor='rgba(255,30,30,0.95)';ctx.shadowBlur=16;
    ctx.beginPath();
    const steps=60;const end=Math.floor(steps*holdProg);
    for(let i=0;i<=end;i++){const t=i/steps;
      const x=(1-t)*(1-t)*lx+2*(1-t)*t*lcx+t*t*lx;
      const y=(1-t)*(1-t)*ty+2*(1-t)*t*mcy+t*t*by;
      if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
    ctx.stroke();ctx.shadowBlur=0;
    ctx.restore();
  }
}
function _getBBox(lm,idxList){
  const sc=document.getElementById('scan-canvas');
  const W=sc.width,H=sc.height;
  let x0=W,y0=H,x1=0,y1=0;
  idxList.forEach(i=>{if(!lm[i])return;const x=(1-lm[i].x)*W,y=lm[i].y*H;
    x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);});
  return{x:x0,y:y0,w:x1-x0,h:y1-y0,cx:(x0+x1)/2,cy:(y0+y1)/2};
}
function _drawScanOverlay(lm,zone,zoneProg){
  const sc=document.getElementById('scan-canvas');
  const ctx=sc.getContext('2d');
  const W=sc.width,H=sc.height;ctx.clearRect(0,0,W,H);
  let dotAlpha;
  if(zoneProg<.20)dotAlpha=zoneProg/.20;
  else if(zoneProg<.78)dotAlpha=1;
  else dotAlpha=(1-zoneProg)/(1-.78);
  dotAlpha=Math.max(0,Math.min(1,dotAlpha));
  ctx.save();ctx.shadowColor=`rgba(255,255,255,${dotAlpha*.7})`;ctx.shadowBlur=8;
  ctx.fillStyle=`rgba(255,255,255,${dotAlpha})`;
  zone.lmIdxs.forEach(idx=>{if(!lm[idx])return;
    const x=(1-lm[idx].x)*W,y=lm[idx].y*H;
    ctx.beginPath();ctx.arc(x,y,3.4,0,Math.PI*2);ctx.fill();});
  ctx.shadowBlur=0;ctx.restore();
}
