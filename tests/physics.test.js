import test from 'node:test';
import assert from 'node:assert/strict';
import {advance,angleDelta,toDisc,strokeSamples,axisPoint,axisStrokeSamples,axisRotation,retuneAxis,TAU,MAX_SPEED,cameraSampleTime,discLayout,spiroStart,spiroGeometry,spiroStrokeSamples,spiroFreeze,spiroMoveGear} from '../public/physics.js';
test('inertia is frame-rate independent',()=>{
  const one=advance(0,40,1);let many={angle:0,speed:40};
  for(let i=0;i<120;i++)many=advance(many.angle,many.speed,1/120);
  assert.ok(Math.abs(one.angle-many.angle)<1e-10);
  assert.ok(Math.abs(one.speed-many.speed)<1e-10);
  assert.ok(one.speed<40 && one.speed>35);
});
test('finger angle crosses seam without jumping',()=>assert.ok(Math.abs(angleDelta(-Math.PI+.01,Math.PI-.01)-.02)<1e-10));
test('surface counter-rotates',()=>{
  const p=toDisc(1,0,Math.PI/2);assert.ok(Math.abs(p.x)<1e-10);assert.equal(p.y,-1);
});
test('stationary contact draws a complete circle',()=>{
  const points=strokeSamples({x:.5,y:0},{x:.5,y:0},0,TAU,.5);
  assert.ok(points.length>1500);
  for(const p of points)assert.ok(Math.abs(Math.hypot(p.x,p.y)-.5)<1e-10);
  assert.ok(points.some(p=>p.x<-.499));
});
test('radial motion makes a continuous spiral at maximum speed',()=>{
  const points=strokeSamples({x:.8,y:0},{x:.1,y:0},0,MAX_SPEED*.05,.8);
  for(let i=1;i<points.length;i++)assert.ok(Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y)<.0021);
  assert.ok(Math.abs(Math.hypot(points.at(-1).x,points.at(-1).y)-.1)<1e-10);
});

test('secondary axis starts at the real contact and stays centred on the selected disc coordinate',()=>{
  const axis={x:.25,y:-.2,rate:2,phase:1.3},pos={x:.7,y:.1};
  const normal=toDisc(pos.x,pos.y,axis.phase),actual=axisPoint(pos,axis.phase,axis);
  assert.ok(Math.hypot(actual.x-normal.x,actual.y-normal.y)<1e-12);
  for(const a of [0,.5,2,7]){
    const movingPivot=toDisc(axis.x,axis.y,-a);
    const p=axisPoint(movingPivot,a,axis);
    assert.ok(Math.hypot(p.x-axis.x,p.y-axis.y)<1e-12);
  }
});
test('secondary rotation produces a noncircular closed curve for a stationary pen',()=>{
  const axis={x:.25,y:0,rate:1,phase:0},pos={x:.6,y:0};
  const samples=axisStrokeSamples(pos,pos,0,TAU,axis);
  const radii=samples.map(p=>Math.hypot(p.x-axis.x,p.y-axis.y));
  assert.ok(Math.max(...radii)-Math.min(...radii)>.49);
  assert.ok(Math.hypot(samples[0].x-samples.at(-1).x,samples[0].y-samples.at(-1).y)<1e-12);
});
test('secondary axis samples remain continuous at maximum speed and all ratios, in both directions',()=>{
  const from={x:.8,y:.05},to={x:-.1,y:.3};
  for(const rate of [-20,-3.75,-1,0,1,2.01,3,20])for(const direction of [-1,1]){
    const axis={x:.5,y:.1,rate,phase:0};
    const samples=axisStrokeSamples(from,to,.2,.2+direction*MAX_SPEED*.05,axis);
    for(let i=1;i<samples.length;i++)assert.ok(Math.hypot(samples[i].x-samples[i-1].x,samples[i].y-samples[i-1].y)<=.00200001);
  }
});

test('changing the rate in flight preserves the exact tip position and the sample seam',()=>{
  const pos={x:.65,y:.1},axis={x:.25,y:-.2,rate:2.5,phase:.3};
  const angle=8.7,next=retuneAxis(axis,angle,-17.35);
  const a=axisPoint(pos,angle,axis),b=axisPoint(pos,angle,next);
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<1e-12);
  const before=axisStrokeSamples(pos,pos,angle-.1,angle,axis).at(-1);
  const after=axisStrokeSamples(pos,pos,angle,angle+.1,next)[0];
  assert.ok(Math.hypot(before.x-after.x,before.y-after.y)<1e-12);
});
test('multiple rate changes integrate signed angle increments, including zero and reversal',()=>{
  let axis={x:.25,y:.1,rate:2.5,phase:0},angle=0,expected=0;
  for(const [delta,rate] of [[.7,-3.25],[.5,0],[1.2,20],[-.4,-20],[.8,1.01]]){
    expected+=axis.rate*delta;angle+=delta;
    axis=retuneAxis(axis,angle,rate);
    assert.ok(Math.abs(angleDelta(axisRotation(angle,axis),expected))<1e-12);
  }
  assert.ok(Math.abs(angleDelta(axisRotation(angle+.3,axis),expected+.3*1.01))<1e-12);
});
test('zero additional rotation on a fresh contact matches the original drawing mode',()=>{
  const axis={x:.55,y:-.1,rate:0,phase:0},pos={x:.75,y:.3};
  for(const a of [-4,0,2.3,15]){
    const p=axisPoint(pos,a,axis),q=toDisc(pos.x,pos.y,a);
    assert.ok(Math.hypot(p.x-q.x,p.y-q.y)<1e-12);
  }
});

test('camera clock skips missed frames without drifting',()=>{
  let t=0;
  for(const now of [11,34,41,71,99,110,205,1001]){
    t=cameraSampleTime(t,now,30);
    assert.ok(Math.abs(t-Math.floor(now*30/1000)*1000/30)<1e-9);
  }
  assert.equal(cameraSampleTime(0,999,1),0);
  assert.equal(cameraSampleTime(0,1000,1),1000);
});
test('150 rpm and 30 fps freeze twelve equally spaced marks in either direction',()=>{
  for(const direction of [-1,1]){
    const speed=direction*150*TAU/60;
    let sample=0;
    for(let i=1;i<=180;i++){
      sample=cameraSampleTime(sample,i*1000/60,30);
      const a=advance(0,speed,sample/1000,0).angle;
      assert.ok(Math.abs(Math.sin(a*6))<1e-9);
    }
  }
});

test('camera controls preserve disc size on tall phones and reserve the top when needed',()=>{
  const base=discLayout(384,740);
  const tall=discLayout(384,740,{bottom:144,right:320});
  assert.equal(tall.r,base.r);
  assert.ok(tall.cy-tall.r-19>=152);
  const small=discLayout(360,480,{bottom:144,right:308});
  assert.ok(small.cy-small.r-19>=152);
  assert.ok(small.cy+small.r+19<=480-100-12);
});
test('camera controls leave the rim clear in landscape',()=>{
  for(const [w,h] of [[823,384],[640,360],[480,320]]){
    const d=discLayout(w,h,{right:200,bottom:200});
    assert.ok(d.cx-d.r-19>=208);
    assert.ok(d.cx+d.r+19<=w-90-12);
  }
});
test('camera controls do not move a disc that already fits',()=>{
  const a=discLayout(390,900),b=discLayout(390,900,{bottom:142,right:316});
  assert.equal(a.cx,b.cx);assert.equal(a.cy,b.cy);assert.equal(a.r,b.r);
});


test('a freely positioned secondary axis needs no ink and starts at the contact',()=>{
  const pos={x:.38,y:.25},angle=1.7,axis={...toDisc(.17,-.63,angle),rate:3,phase:angle};
  const q=axisPoint(pos,angle,axis),expected=toDisc(pos.x,pos.y,angle);
  assert.ok(Math.hypot(q.x-expected.x,q.y-expected.y)<1e-12);
});
test('spirograph starts at the selected pen point and the gear stays tangent to the ring',()=>{
  for(const ratio of [2,3.5,7,20]){
    const radius=1/ratio,point={x:1-radius*.7,y:radius*.2};
    const gear=spiroStart(point,1.3,ratio);
    const start=spiroGeometry(1.3,gear).tip;
    assert.ok(Math.hypot(start.x-point.x,start.y-point.y)<1e-12);
    for(const angle of [-12,0,1.3,3,17]){
      const {center,tip}=spiroGeometry(angle,gear);
      assert.ok(Math.abs(Math.hypot(center.x,center.y)+radius-1)<1e-12);
      assert.ok(Math.hypot(tip.x-center.x,tip.y-center.y)<=radius+1e-12);
      assert.ok(Math.hypot(tip.x,tip.y)<=1+1e-12);
    }
  }
});
test('rolling circle yields the classical hypocycloid and closes for rational ratios',()=>{
  const gear=spiroStart({x:1,y:0},0,3);
  const p=spiroGeometry(Math.PI/2,gear).tip;
  assert.ok(Math.abs(p.x+1/3)<1e-12);
  assert.ok(Math.abs(p.y-2/3)<1e-12);
  const g=spiroStart({x:.9,y:0},0,3.5);
  const a=spiroGeometry(0,g).tip,b=spiroGeometry(2*TAU,g).tip;
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<1e-12);
});
test('spirograph samples remain continuous at maximum speed and both directions',()=>{
  for(const ratio of [2,3.5,20])for(const direction of [-1,1]){
    const gear=spiroStart({x:1,y:0},0,ratio);
    const points=spiroStrokeSamples(.1,.1+direction*MAX_SPEED*.05,gear);
    for(let i=1;i<points.length;i++)assert.ok(Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y)<=.00200001);
  }
});

test('unrestricted pen starts exactly at any selected position',()=>{
  for(const outside of [false,true])for(const point of [{x:-.7,y:.2},{x:0,y:0},{x:.9,y:-.1}]){
    const gear=spiroStart(point,2,3.5,.4,.48,outside);
    const actual=spiroGeometry(2,gear).tip;
    assert.ok(Math.hypot(actual.x-point.x,actual.y-point.y)<1e-12);
  }
});
test('outside rolling yields an epicycloid and no-slip tangency',()=>{
  const gear=spiroStart({x:1,y:0},0,3,0,1,true);
  const p=spiroGeometry(Math.PI/2,gear);
  assert.ok(Math.abs(p.center.y-4/3)<1e-12);
  assert.ok(Math.abs(p.tip.x+1/3)<1e-12);
  for(const angle of [0,.4,2,8]){
    const {center,radius,ring}=spiroGeometry(angle,gear);
    assert.ok(Math.abs(Math.hypot(center.x,center.y)-radius-ring)<1e-12);
  }
});
test('freeze preserves center and tip and drag switches side with discrete gear sizes',()=>{
  for(const outside of [false,true]){
    const gear=spiroStart({x:-.6,y:.2},.1,3.5,1,.48,outside);
    const now=8.7,a=spiroGeometry(now,gear),frozen=spiroFreeze(gear,now),b=spiroGeometry(now,frozen);
    for(const k of ['center','tip'])assert.ok(Math.hypot(a[k].x-b[k].x,a[k].y-b[k].y)<1e-12);
    for(const x of [.1,.32,.49,.65,.95]){
      const moved=spiroMoveGear(gear,now,{x,y:0});
      assert.equal(moved.outside,x>.48);
      assert.ok(Math.abs(72/moved.ratio-Math.round(72/moved.ratio))<1e-12);
      assert.ok(moved.ratio>=2&&moved.ratio<=12);
      assert.ok(Math.abs(moved.dx-frozen.dx)<1e-12);
    }
  }
});
test('long pen arms sample smoothly in both rolling modes',()=>{
  for(const outside of [false,true])for(const ratio of [2,3.5,12]){
    const gear=spiroStart({x:-.8,y:.3},0,ratio,0,.48,outside);
    for(const sign of [-1,1]){
      const points=spiroStrokeSamples(.1,.1+sign*MAX_SPEED*.05,gear);
      for(let i=1;i<points.length;i++)assert.ok(Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y)<=.00200001);
    }
  }
});
