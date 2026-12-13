import {setupColorPicker} from './color-picker.js';
import {TAU, MAX_SPEED, advance, angleDelta, toDisc, strokeSamples, axisPoint, axisStrokeSamples, retuneAxis, cameraSampleTime, discLayout, spiroStart, spiroGeometry, spiroStrokeSamples, spiroFreeze, spiroMoveGear} from './physics.js';
import {WIDTHS, contactPressure, strokeWidth, nextHue, recentColors} from './brush.js';
import {RotationBlur} from './rotation-blur.js';
import {setupGallery} from './gallery.js';

const canvas=document.querySelector('#disc'), ctx=canvas.getContext('2d',{alpha:false});
const ink=document.createElement('canvas');
ink.width=ink.height=1536;
const brush=ink.getContext('2d');
const rotationBlur=new RotationBlur();
let inkRevision=0;
const buttons=Object.fromEntries([...document.querySelectorAll('button')].map(b=>[b.id,b]));
const pointers=new Map(), history=[];
let width=0,height=0,cx=0,cy=0,r=0,dpr=1;
let angle=0,speed=0,lastTime=performance.now(),tool='pen',size=0;
let dirty=false,saveTimer,db,restoring=true,installPrompt;
let cameraOn=false,cameraFPS=30,cameraBlur=false;
let cameraTime=lastTime,cameraAngle=angle,cameraSpeed=speed,cameraFrame=true;
const cameraPanel=document.querySelector('#camera-panel');
const fpsSlider=document.querySelector('#camera-fps');
const fpsField=document.querySelector('#camera-fps-value');
const rpmSlider=document.querySelector('#camera-rpm');
const rpmField=document.querySelector('#camera-rpm-value');
let axis=null,pickingAxis=false,tracer=null,pickingTrace=false,axisRate=1;
const SPIRO_RING=.48;
let spiroMode=false,spiroViewAngle=0,spiroGear=null;
const rateControl=document.querySelector('#axis-rate-control');
const rateSlider=document.querySelector('#axis-rate');
const rateField=document.querySelector('#axis-rate-value');
let color='#ffffff',rainbow=false,rainbowHue=0,pressureEnabled=true,recents=[];
try {
  const prefs=JSON.parse(localStorage.getItem('rotator-brush')||'{}');
  if(/^#[\da-f]{6}$/i.test(prefs.color))color=prefs.color;
  if(Number.isInteger(prefs.size) && prefs.size>=0 && prefs.size<WIDTHS.length)size=prefs.size;
  pressureEnabled=prefs.pressure!==false;
  if(Array.isArray(prefs.recents))recents=[...new Set(prefs.recents.filter(c=>/^#[\da-f]{6}$/i.test(c)))].slice(0,6);
}catch{}
function savePreferences(){
  try{localStorage.setItem('rotator-brush',JSON.stringify({color,size,pressure:pressureEnabled,recents}));}catch{}
}

function resize(){
  // Cancel contacts when orientation changes; keep the full-resolution drawing.
  pointers.clear();cameraFrame=true;
  width=innerWidth;height=innerHeight;dpr=Math.min(devicePixelRatio||1,2);
  canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
  layoutDisc();
}
function layoutDisc(){
  const controls=cameraOn?document.querySelector('#camera-tools').getBoundingClientRect():null;
  ({cx,cy,r}=discLayout(width,height,controls));
  cameraFrame=true;
}
function position(e){return {x:(e.clientX-cx)/r,y:(e.clientY-cy)/r};}
function updateAxisUI(){
  buttons.axis.setAttribute('aria-pressed',String(!!axis||pickingAxis));
  buttons.axis.setAttribute('aria-label',axis||pickingAxis?'Zusatzachse abwählen':'Zusatzachse wählen');
  buttons.spiro.setAttribute('aria-pressed',String(spiroMode));
  buttons.tracer.hidden=!axis;
  rateControl.hidden=!axis;
  buttons.tracer.setAttribute('aria-pressed',String(!!tracer||pickingTrace));
  buttons['spiro-side'].hidden=!spiroMode;
  buttons['spiro-side'].setAttribute('aria-pressed',String(!!spiroGear?.outside));
  syncRateUI();
}
function stopTrace(){
  if(spiroMode){
    if(spiroGear)spiroGear=spiroFreeze(spiroGear,angle);
    speed=0;
  }
  tracer=null;pickingTrace=false;cameraFrame=true;updateAxisUI();
}
function resetAxis(){
  if(spiroMode){angle=spiroViewAngle;speed=0;spiroMode=false;spiroGear=null;resetCamera();}
  axis=null;pickingAxis=false;stopTrace();
}
function makeContact(kind,pos,type,pressure,contactTool=tool){
  return {kind,type,pos,previous:pos,angle,tool:contactTool,size,pressure,previousPressure:pressure,
    pressureEnabled,color,rainbow,hue:rainbowHue,time:performance.now(),
    axis:kind==='draw'&&axis?{...axis,rate:axisRate,phase:angle}:null};
}
function snapshot(){
  history.push(brush.getImageData(0,0,ink.width,ink.height));
  if(history.length>6)history.shift();
  buttons.undo.disabled=false;
}
function changed(){inkRevision++;dirty=true;clearTimeout(saveTimer);saveTimer=setTimeout(save,700);}
function save(){
  if(!db || !dirty)return;
  dirty=false;
  ink.toBlob(blob=>{
    if(!blob)return;
    const tx=db.transaction('art','readwrite');
    tx.objectStore('art').put(blob,'drawing');
    tx.onerror=()=>{dirty=true;};
  });
}
function drawContact(p){
  if(p.kind!=='draw')return;
  const points=p.spiro
    ?spiroStrokeSamples(p.angle,angle,p.spiro,.004)
    :p.axis
    ?axisStrokeSamples(p.previous,p.pos,p.angle,angle,p.axis,.004)
    :strokeSamples(p.previous,p.pos,p.angle,angle,Math.max(Math.hypot(p.previous.x,p.previous.y),Math.hypot(p.pos.x,p.pos.y)),.004);
  brush.save();
  brush.translate(ink.width/2,ink.height/2);brush.scale(ink.width/2,ink.height/2);
  brush.beginPath();brush.arc(0,0,1,0,TAU);brush.clip();
  brush.globalCompositeOperation=p.tool==='eraser'?'destination-out':'source-over';
  brush.strokeStyle=brush.fillStyle=p.color;brush.lineCap=brush.lineJoin='round';
  const startWidth=strokeWidth(p.size,p.type,p.previousPressure,p.pressureEnabled,p.tool==='eraser');
  const endWidth=strokeWidth(p.size,p.type,p.pressure,p.pressureEnabled,p.tool==='eraser');
  const spectrum=p.rainbow && p.tool!=='eraser';
  if(!spectrum && Math.abs(startWidth-endWidth)<.00001){
    brush.lineWidth=endWidth;
    brush.beginPath();brush.moveTo(points[0].x,points[0].y);
    for(let i=1;i<points.length;i++)brush.lineTo(points[i].x,points[i].y);
    brush.stroke();
  }else{
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      if(spectrum){
        p.hue=nextHue(p.hue,Math.hypot(b.x-a.x,b.y-a.y));
        brush.strokeStyle=brush.fillStyle=`hsl(${p.hue} 100% 65%)`;
      }
      brush.lineWidth=startWidth+(endWidth-startWidth)*i/(points.length-1);
      brush.beginPath();brush.moveTo(a.x,a.y);brush.lineTo(b.x,b.y);brush.stroke();
    }
  }
  brush.lineWidth=endWidth;
  const end=points.at(-1);brush.beginPath();brush.arc(end.x,end.y,brush.lineWidth/2,0,TAU);brush.fill();
  brush.restore();
  p.previous={...p.pos};p.angle=angle;p.previousPressure=p.pressure;
  if(spectrum)rainbowHue=p.hue;
  changed();
}
function step(now){
  now=Math.max(now,lastTime);
  const dt=Math.min((now-lastTime)/1000,.05);lastTime=now;
  const held=[...pointers.values()].some(p=>p.kind==='spin');
  // In camera mode the motor holds its speed between gestures.
  const drag=held?4.5:cameraOn||spiroMode?0:undefined;
  if(cameraOn){
    const sample=cameraSampleTime(cameraTime,now,cameraFPS);
    if(sample>cameraTime){
      const offset=Math.max(0,Math.min(dt,(sample-now)/1000+dt));
      const captured=advance(angle,speed,offset,drag);
      cameraAngle=captured.angle;cameraSpeed=captured.speed;
      cameraTime=sample;cameraFrame=true;
    }
  }
  const next=advance(angle,speed,dt,drag);
  angle=next.angle;speed=Math.abs(next.speed)<.003?0:next.speed;
  for(const p of pointers.values())drawContact(p);
  if(tracer&&tracer.angle!==angle)drawContact(tracer);
  // Do not wrap while a manual or automatic contact is tracing a curve.
  if(!pointers.size&&!tracer&&!spiroMode)angle%=TAU;
}
canvas.addEventListener('pointerdown',e=>{
  closePanels();
  if(restoring || (e.pointerType==='mouse' && e.button!==0))return;
  const pos=position(e),distance=Math.hypot(pos.x,pos.y);
  if(distance>1+50/r)return;
  if(e.pointerType==='touch' && distance<1 && [...pointers.values()].some(p=>p.type==='pen'))return;
  if(e.pointerType==='pen')for(const [id,p] of pointers)if(p.kind==='draw' && p.type==='touch')pointers.delete(id);
  e.preventDefault();step(performance.now());
  const kind=distance>1?'spin':'draw';
  if(kind==='draw'&&pickingAxis){
    axis=toDisc(pos.x,pos.y,angle);pickingAxis=false;speed=0;cameraFrame=true;updateAxisUI();
    return;
  }
  if(spiroMode&&kind==='draw'){
    if(pointers.size)return;
    const q=toDisc(pos.x,pos.y,spiroViewAngle);
    const {center}=spiroGeometry(angle,spiroGear);
    const hitCenter=Math.hypot(q.x-center.x,q.y-center.y)<=Math.max(10/r,.018);
    stopTrace();resetCamera();
    const before={...spiroGear};
    const p={kind:hitCenter?'spiro-gear':'spiro-pen',pos,start:pos,before,moved:false,type:e.pointerType};
    pointers.set(e.pointerId,p);canvas.setPointerCapture(e.pointerId);
    if(!hitCenter)setSpiroPen(pos);
    cameraFrame=true;return;
  }
  if(kind==='draw'&&pickingTrace&&axis){
    pickingTrace=false;
    snapshot();
    tracer=makeContact('draw',pos,'mouse',.5);
    drawContact(tracer);updateAxisUI();return;
  }
  if(kind==='draw'&&tracer)stopTrace();
  canvas.setPointerCapture(e.pointerId);
  if(kind==='spin' && [...pointers.values()].some(p=>p.kind==='spin'))return;
  if(kind==='draw' && ![...pointers.values()].some(p=>p.kind==='draw'))snapshot();
  const pressure=contactPressure(e.pressure);
  const p=makeContact(kind,pos,e.pointerType,pressure,(e.button===5 || e.buttons===32)?'eraser':tool);
  pointers.set(e.pointerId,p);drawContact(p);
});
canvas.addEventListener('pointermove',e=>{
  const p=pointers.get(e.pointerId);if(!p)return;
  e.preventDefault();
  const now=performance.now(),pos=position(e);
  if(p.kind==='spiro-gear'||p.kind==='spiro-pen'){
    if(Math.hypot(pos.x-p.start.x,pos.y-p.start.y)*r>4)p.moved=true;
    if(p.kind==='spiro-gear'){
      if(p.moved){
        spiroGear=spiroMoveGear(p.before,angle,toDisc(pos.x,pos.y,spiroViewAngle));
        updateAxisUI();
      }
    }else setSpiroPen(pos);
    p.pos=pos;cameraFrame=true;return;
  }
  // Interpolate position and rotation together; drawing a radial jump after
  // advancing the old position would leave stair steps in fast spirals.
  if(p.kind==='draw'){
    p.pos=pos;p.pressure=contactPressure(e.pressure);step(now);return;
  }
  step(now);
  if(p.kind==='spin'){
    const delta=angleDelta(Math.atan2(pos.y,pos.x),Math.atan2(p.pos.y,p.pos.x));
    if(Math.hypot(pos.x,pos.y)>.6){
      // Tangential gesture acts as torque. Repeated flicks build momentum.
      speed=Math.max(-MAX_SPEED,Math.min(MAX_SPEED,speed+delta*24));
      angle+=delta*.35;
    }
    p.time=now;
  }
  p.pos=pos;p.pressure=contactPressure(e.pressure);
  drawContact(p);
});
function release(e){
  if(!pointers.has(e.pointerId))return;
  const p=pointers.get(e.pointerId);
  step(performance.now());pointers.delete(e.pointerId);
  if(p.kind==='spiro-gear'||p.kind==='spiro-pen'){
    if(e.type==='pointerup'){
      if(p.kind==='spiro-pen')setSpiroPen(position(e));
      if(p.kind==='spiro-pen'||!p.moved){
        if(p.kind==='spiro-gear')setSpiroPen(position(e));
        startSpiroTrace();
      }
    }else{
      spiroGear=p.before;updateAxisUI();
    }
    cameraFrame=true;
  }
  save();
}
for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,release);
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('wheel',e=>{
  e.preventDefault();step(performance.now());
  const delta=(e.deltaY+e.deltaX)*(e.deltaMode===1?16:e.deltaMode===2?height:1);
  speed=Math.max(-MAX_SPEED,Math.min(MAX_SPEED,speed+delta*.025));
},{passive:false});

function render(now){
  step(now);
  if(cameraOn){
    syncCameraSpeed();
    if(speed===0){cameraAngle=angle;cameraSpeed=0;cameraFrame=true;}
    if(!cameraFrame){requestAnimationFrame(render);return;}
    cameraFrame=false;
  }
  const motorAngle=cameraOn?cameraAngle:angle;
  const viewAngle=spiroMode?spiroViewAngle:motorAngle;
  const viewSpeed=spiroMode?0:cameraOn?cameraSpeed:speed;
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#080808';ctx.fillRect(0,0,width,height);
  ctx.save();ctx.translate(cx,cy);
  // A generous, subtly grooved flywheel rim doubles as the touch target.
  ctx.beginPath();ctx.arc(0,0,r+19,0,TAU);ctx.fillStyle='#171717';ctx.fill();
  ctx.beginPath();ctx.arc(0,0,r+19,0,TAU);ctx.strokeStyle='#303030';ctx.lineWidth=1;ctx.stroke();
  ctx.save();ctx.rotate(motorAngle);
  for(let i=0;i<96;i++){
    const a=i*TAU/96;ctx.beginPath();ctx.moveTo(Math.cos(a)*(r+9),Math.sin(a)*(r+9));ctx.lineTo(Math.cos(a)*(r+13),Math.sin(a)*(r+13));ctx.strokeStyle=i%8===0?'#555':'#303030';ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath();ctx.arc(0,0,r,0,TAU);ctx.fillStyle='#000';ctx.fill();ctx.save();ctx.clip();
  const blurred=cameraOn&&!cameraBlur?{canvas:ink,offset:0}:rotationBlur.frame(ink,viewSpeed,r*dpr,inkRevision);
  ctx.rotate(viewAngle+blurred.offset);
  ctx.drawImage(blurred.canvas,-r,-r,r*2,r*2);
  ctx.restore();
  ctx.beginPath();ctx.arc(0,0,1.5,0,TAU);ctx.fillStyle='#555';ctx.fill();
  // Draw the guides in screen space, never into the artwork or exported PNG.
  if(axis){
    const a=toDisc(axis.x,axis.y,-viewAngle);
    ctx.save();ctx.translate(a.x*r,a.y*r);
    ctx.strokeStyle='#000';ctx.lineWidth=4;
    const mark=()=>{ctx.beginPath();ctx.arc(0,0,7,0,TAU);ctx.moveTo(-11,0);ctx.lineTo(-4,0);ctx.moveTo(4,0);ctx.lineTo(11,0);ctx.moveTo(0,-11);ctx.lineTo(0,-4);ctx.moveTo(0,4);ctx.lineTo(0,11);ctx.stroke();};
    mark();ctx.strokeStyle='#55e6c1';ctx.lineWidth=1.5;mark();ctx.restore();
    if(tracer){
      const q=axisPoint(tracer.pos,viewAngle,tracer.axis),tip=toDisc(q.x,q.y,-viewAngle);
      if(Math.hypot(q.x,q.y)<=1){
        ctx.beginPath();ctx.arc(tip.x*r,tip.y*r,5,0,TAU);
        ctx.strokeStyle='#000';ctx.lineWidth=3;ctx.stroke();
        ctx.strokeStyle='#fff';ctx.lineWidth=1;ctx.stroke();
      }
    }
  }
  if(spiroMode){
    const gear=tracer?.spiro??spiroGear;
    const {center,tip,radius,ring}=spiroGeometry(motorAngle,gear);
    const c=toDisc(center.x,center.y,-viewAngle),p=toDisc(tip.x,tip.y,-viewAngle);
    ctx.save();
    // The ring is smaller than the paper so both rolling sides have room.
    ctx.beginPath();ctx.arc(0,0,r*ring,0,TAU);
    ctx.strokeStyle='#55e6c180';ctx.lineWidth=1.2;ctx.stroke();
    ctx.beginPath();ctx.arc(c.x*r,c.y*r,r*radius,0,TAU);
    ctx.fillStyle='#55e6c112';ctx.fill();ctx.strokeStyle='#55e6c1';ctx.lineWidth=1.5;ctx.stroke();
    ctx.beginPath();ctx.moveTo(c.x*r,c.y*r);ctx.lineTo(p.x*r,p.y*r);
    ctx.strokeStyle='#55e6c199';ctx.stroke();
    // A crosshair is the draggable gear-center handle; the white dot is the pen.
    ctx.beginPath();ctx.arc(c.x*r,c.y*r,7,0,TAU);ctx.fillStyle='#102520';ctx.fill();
    ctx.strokeStyle='#55e6c1';ctx.lineWidth=1.2;ctx.stroke();
    ctx.beginPath();ctx.moveTo(c.x*r-4,c.y*r);ctx.lineTo(c.x*r+4,c.y*r);ctx.moveTo(c.x*r,c.y*r-4);ctx.lineTo(c.x*r,c.y*r+4);ctx.stroke();
    ctx.beginPath();ctx.arc(p.x*r,p.y*r,4,0,TAU);ctx.fillStyle='#fff';ctx.fill();
    ctx.restore();
  }
  ctx.restore();requestAnimationFrame(render);
}
function resetCamera(){
  cameraTime=lastTime;cameraAngle=angle;cameraSpeed=speed;cameraFrame=true;
}
function syncCameraSpeed(){
  const rpm=Math.round(speed*60/TAU);
  if(rpmSlider.valueAsNumber!==rpm)rpmSlider.value=String(rpm);
  if(document.activeElement!==rpmField&&rpmField.valueAsNumber!==rpm)rpmField.value=String(rpm);
}
function setCameraFPS(value){
  if(!Number.isFinite(value))return;
  step(performance.now());
  cameraFPS=Math.round(Math.max(1,Math.min(60,value))*10)/10;
  fpsSlider.value=fpsField.value=String(cameraFPS);
  resetCamera();
}
function setCameraRPM(value){
  if(!Number.isFinite(value))return;
  step(performance.now());
  speed=Math.round(Math.max(-480,Math.min(480,value)))*TAU/60;
  rpmSlider.value=rpmField.value=String(Math.round(speed*60/TAU));
  resetCamera();
}
buttons.camera.onclick=()=>{
  step(performance.now());closePanels();
  cameraOn=!cameraOn;
  buttons.camera.setAttribute('aria-pressed',String(cameraOn));
  buttons.camera.setAttribute('aria-expanded',String(cameraOn));
  cameraPanel.hidden=!cameraOn;
  pointers.clear();layoutDisc();
  resetCamera();syncCameraSpeed();
};
buttons['camera-blur'].onclick=()=>{
  cameraBlur=!cameraBlur;
  buttons['camera-blur'].setAttribute('aria-pressed',String(cameraBlur));
  cameraFrame=true;
};
fpsSlider.addEventListener('input',()=>setCameraFPS(fpsSlider.valueAsNumber));
rpmSlider.addEventListener('input',()=>setCameraRPM(rpmSlider.valueAsNumber));
for(const [field,setter,sync] of [
  [fpsField,setCameraFPS,()=>{fpsField.value=String(cameraFPS);}],
  [rpmField,setCameraRPM,()=>{rpmField.value=String(Math.round(speed*60/TAU));}]
]){
  field.addEventListener('change',()=>{setter(field.valueAsNumber);sync();});
  field.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();field.blur();}});
  field.addEventListener('blur',sync);
}
function select(value){tool=value;buttons.pen.setAttribute('aria-pressed',value==='pen');buttons.eraser.setAttribute('aria-pressed',value==='eraser');}
buttons.pen.onclick=()=>{stopTrace();select('pen');};
buttons.eraser.onclick=()=>{stopTrace();select('eraser');};
buttons.axis.onclick=()=>{
  step(performance.now());pointers.clear();closePanels();
  if(axis||pickingAxis){resetAxis();return;}
  if(spiroMode)resetAxis();
  speed=0;pickingAxis=true;updateAxisUI();
};
buttons.spiro.onclick=()=>{
  step(performance.now());pointers.clear();closePanels();
  if(spiroMode){resetAxis();return;}
  resetAxis();speed=0;spiroViewAngle=angle;spiroMode=true;
  spiroGear={phase:angle,ratio:3,direction:-spiroViewAngle,ring:SPIRO_RING,outside:false,dx:.1*Math.cos(spiroViewAngle),dy:-.1*Math.sin(spiroViewAngle)};
  resetCamera();updateAxisUI();
};
function setSpiroPen(pos){
  const {direction}=spiroGeometry(angle,spiroGear);
  spiroGear=spiroStart(toDisc(pos.x,pos.y,spiroViewAngle),angle,spiroGear.ratio,direction,spiroGear.ring,spiroGear.outside);
}
function startSpiroTrace(){
  snapshot();
  tracer=makeContact('draw',{x:0,y:0},'mouse',.5);
  tracer.spiro={...spiroGear};
  drawContact(tracer);speed=TAU/4;resetCamera();updateAxisUI();
}
buttons['spiro-side'].onclick=()=>{
  if(!spiroMode)return;
  step(performance.now());pointers.clear();stopTrace();
  spiroGear={...spiroGear,outside:!spiroGear.outside};
  resetCamera();updateAxisUI();
};
buttons.tracer.onclick=()=>{
  step(performance.now());pointers.clear();closePanels();
  if(!axis)return;
  if(tracer||pickingTrace){stopTrace();return;}
  speed=0;pickingTrace=true;updateAxisUI();
};
function syncRateUI(){
  const rate=axisRate;
  rateSlider.value=String(rate);
  rateSlider.setAttribute('aria-valuetext',rate.toFixed(2)+'×');
  if(document.activeElement!==rateField)rateField.value=rate.toFixed(2);
}
function setAxisRate(value){
  if(!Number.isFinite(value))return;
  const rate=Math.round(Math.max(-20,Math.min(20,value))*100)/100;
  if(rate!==axisRate){
    // Complete the segment at the old rate, including any direct rim movement.
    // Then re-anchor every active drawing contact at its current phase.
    step(performance.now());
    for(const p of pointers.values())if(p.axis)p.axis=retuneAxis(p.axis,angle,rate);
    if(tracer?.axis)tracer.axis=retuneAxis(tracer.axis,angle,rate);
    axisRate=rate;
  }
  syncRateUI();
}
rateSlider.addEventListener('input',()=>{
  setAxisRate(rateSlider.valueAsNumber);
  rateField.value=axisRate.toFixed(2);
});
function commitRateField(){
  setAxisRate(rateField.valueAsNumber);
  rateField.value=axisRate.toFixed(2);
}
rateField.addEventListener('change',commitRateField);
rateField.addEventListener('blur',commitRateField);
rateField.addEventListener('keydown',e=>{
  if(e.key==='Enter'){e.preventDefault();rateField.blur();}
});
updateAxisUI();
const sizePanel=document.querySelector('#sizes'),palette=document.querySelector('#palette'),colorPanel=document.querySelector('#color-picker');
let customColorChanged=false;
function rememberCustomColor(){
  if(!customColorChanged)return;customColorChanged=false;recents=recentColors(recents,color);renderRecents();updateBrushUI();savePreferences();
}
function closePanels(){
  rememberCustomColor();sizePanel.hidden=palette.hidden=colorPanel.hidden=true;
  buttons['custom-color'].setAttribute('aria-expanded','false');
  buttons.size.setAttribute('aria-expanded','false');buttons.color.setAttribute('aria-expanded','false');
}
function togglePanel(panel,button){const open=panel.hidden;closePanels();panel.hidden=!open;button.setAttribute('aria-expanded',String(open));}
buttons.size.onclick=()=>togglePanel(sizePanel,buttons.size);
buttons.color.onclick=()=>togglePanel(palette,buttons.color);
buttons['custom-color'].onclick=()=>{picker.setColor(color);togglePanel(colorPanel,buttons['custom-color']);buttons.color.setAttribute('aria-expanded','true');document.querySelector('#color-field').focus();};
buttons['color-back'].onclick=()=>{togglePanel(palette,buttons.color);buttons['custom-color'].focus();};
function updateBrushUI(){
  buttons.size.querySelector('circle').setAttribute('r',[2,3.5,5.5,8][size]);
  buttons.size.dataset.size=size;
  buttons.size.setAttribute('aria-label',`Strichstärke wählen, Stufe ${size+1}`);
  document.querySelectorAll('[data-width]').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.width)===size)));
  buttons.pressure.setAttribute('aria-pressed',String(pressureEnabled));
  buttons.rainbow.setAttribute('aria-pressed',String(rainbow));
  buttons.color.classList.toggle('rainbow',rainbow);
  buttons.color.style.setProperty('--ink',color);

  document.querySelectorAll('[data-color]').forEach(b=>b.setAttribute('aria-pressed',String(!rainbow && b.dataset.color===color)));
}
document.querySelectorAll('[data-width]').forEach(b=>b.onclick=()=>{
  size=Number(b.dataset.width);updateBrushUI();savePreferences();closePanels();
});
buttons.pressure.onclick=()=>{pressureEnabled=!pressureEnabled;updateBrushUI();savePreferences();};
function renderRecents(){
  const row=document.querySelector('#recents');row.replaceChildren();row.hidden=!recents.length;
  for(const c of recents){
    const b=document.createElement('button');b.className='swatch';b.dataset.color=c;
    b.style.setProperty('--ink',c);b.setAttribute('aria-label',`Letzte Farbe ${c}`);
    b.onclick=()=>chooseColor(c);row.append(b);
  }
}
function chooseColor(value){
  color=value;rainbow=false;recents=recentColors(recents,color);
  renderRecents();updateBrushUI();savePreferences();select('pen');closePanels();
}
document.querySelectorAll('#presets [data-color]').forEach(b=>b.onclick=()=>chooseColor(b.dataset.color));
renderRecents();
const picker=setupColorPicker(color,value=>{
  color=value;rainbow=false;customColorChanged=true;updateBrushUI();savePreferences();select('pen');
});
buttons.rainbow.onclick=()=>{rainbow=!rainbow;select('pen');updateBrushUI();closePanels();};
document.addEventListener('pointerdown',e=>{if(!e.target.closest('nav'))closePanels();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closePanels();if(pickingAxis||pickingTrace||tracer||axis||spiroMode)resetAxis();}});
updateBrushUI();
buttons.stop.onclick=()=>{step(performance.now());speed=0;};
buttons.undo.onclick=()=>{
  if(!history.length)return;pointers.clear();stopTrace();brush.putImageData(history.pop(),0,0);
  buttons.undo.disabled=!history.length;changed();
};
buttons.clear.onclick=()=>{pointers.clear();resetAxis();snapshot();brush.clearRect(0,0,ink.width,ink.height);changed();};
window.addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]')||e.target.closest('input,#color-field'))return;
  if(e.code==='Space'){e.preventDefault();buttons.stop.click();}
  if((e.ctrlKey||e.metaKey) && e.key==='z'){e.preventDefault();buttons.undo.click();}
});
window.addEventListener('resize',resize);
document.addEventListener('visibilitychange',()=>{pointers.clear();lastTime=performance.now();resetCamera();if(document.hidden){stopTrace();rememberCustomColor();save();}});
window.addEventListener('pagehide',()=>{rememberCustomColor();save();});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;buttons.install.hidden=false;});
buttons.install.onclick=async()=>{if(!installPrompt)return;await installPrompt.prompt();installPrompt=null;buttons.install.hidden=true;};
window.addEventListener('appinstalled',()=>{buttons.install.hidden=true;});

try{
  const request=indexedDB.open('rotator',2);
  request.onupgradeneeded=()=>{
    if(!request.result.objectStoreNames.contains('art'))request.result.createObjectStore('art');
    if(!request.result.objectStoreNames.contains('gallery'))request.result.createObjectStore('gallery',{keyPath:'id',autoIncrement:true});
  };
  request.onsuccess=()=>{
    db=request.result;
    db.onversionchange=()=>{db.close();db=null;};
    const read=db.transaction('art').objectStore('art').get('drawing');
    read.onsuccess=async()=>{
      try{if(read.result){const bitmap=await createImageBitmap(read.result);brush.drawImage(bitmap,0,0,ink.width,ink.height);bitmap.close();inkRevision++;}}catch{}finally{restoring=false;}
    };
    read.onerror=()=>{restoring=false;};
  };
  request.onerror=()=>{restoring=false;};
  request.onblocked=()=>{restoring=false;};
}catch{restoring=false;}
setupGallery({getDB:()=>db,isReady:()=>!restoring,ink,
  pause:()=>{step(performance.now());pointers.clear();speed=0;stopTrace();closePanels();},
  open:bitmap=>{resetAxis();snapshot();brush.clearRect(0,0,ink.width,ink.height);brush.drawImage(bitmap,0,0);angle=0;changed();save();}
});
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(console.warn);
resize();requestAnimationFrame(render);
