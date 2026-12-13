export const TAU = Math.PI * 2;
export const MAX_SPEED = TAU * 8;
export const DRAG = 0.075;
export function angleDelta(a, b) { return Math.atan2(Math.sin(a-b), Math.cos(a-b)); }
export function advance(angle, speed, dt, drag = DRAG) {
  const decay = Math.exp(-drag * dt);
  return { angle: angle + (drag ? speed * (1-decay)/drag : speed*dt), speed: speed*decay };
}
export function toDisc(x, y, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return { x: x*c + y*s, y: -x*s + y*c };
}
// Sample the rotating surface, not just pointer events. Even a stationary pen draws.
export function strokeSamples(from, to, a0, a1, radius, spacing = 0.002) {
  const distance = Math.hypot(to.x-from.x,to.y-from.y) + Math.abs(a1-a0)*radius;
  const count = Math.max(1, Math.ceil(distance/spacing));
  return Array.from({length:count+1}, (_,i) => {
    const t=i/count;
    return toDisc(from.x+(to.x-from.x)*t,from.y+(to.y-from.y)*t,a0+(a1-a0)*t);
  });
}

// A second rotating coordinate system, centred on a point fixed to the disc.
// Each new contact starts with zero relative phase so it lands under the pen.
// Anchor the accumulated secondary angle when the rate changes. This is
// equivalent to integrating rate * d(main angle), without retroactive jumps.
export function axisRotation(angle,axis){
  return (axis.rotation??0)+axis.rate*(angle-axis.phase);
}
export function retuneAxis(axis,angle,rate){
  return {...axis,rotation:axisRotation(angle,axis)%TAU,phase:angle,rate};
}
export function axisPoint(pos, angle, axis) {
  const q = toDisc(pos.x,pos.y,angle);
  const local = toDisc(q.x-axis.x,q.y-axis.y,axisRotation(angle,axis));
  return {x:axis.x+local.x,y:axis.y+local.y};
}
export function axisStrokeSamples(from,to,a0,a1,axis,spacing=.002) {
  const radius=Math.max(Math.hypot(from.x,from.y),Math.hypot(to.x,to.y));
  // Upper bound on the path length: pointer travel plus both rotations.
  const distance=Math.hypot(to.x-from.x,to.y-from.y)+Math.abs(a1-a0)*
    (radius+Math.abs(axis.rate)*(radius+Math.hypot(axis.x,axis.y)));
  const count=Math.max(1,Math.ceil(distance/spacing));
  return Array.from({length:count+1},(_,i)=>{
    const t=i/count;
    return axisPoint({x:from.x+(to.x-from.x)*t,y:from.y+(to.y-from.y)*t},a0+(a1-a0)*t,axis);
  });
}

// Latest exposure on a fixed virtual camera clock, without accumulating
// display-frame jitter. The browser may skip exposures, never shift the clock.
export function cameraSampleTime(previous, now, fps) {
  const count=Math.max(0,Math.floor((now-previous)*fps/1000+1e-9));
  return previous+count*1000/fps;
}

// Keep the entire flywheel (including its 19px rim) clear of camera controls.
// Preserve the original geometry whenever there is already enough space.
export function discLayout(width,height,controls=null){
  const landscape=width>height&&height<=600;
  const areaW=width-(landscape?90:0),areaH=height-(landscape?0:100);
  let cx=areaW/2,cy=areaH/2;
  let r=Math.max(30,Math.min(areaW-24,areaH-24)/2-24);
  if(!controls)return {cx,cy,r};
  const rim=19, gap=8, margin=12;
  if(landscape){
    const left=controls.right+gap,right=areaW-margin;
    if(cx-r-rim<left){
      r=Math.max(1,Math.min(r,(right-left)/2-rim));
      cx=Math.max(left+r+rim,Math.min(cx,right-r-rim));
    }
  }else{
    const top=controls.bottom+gap,bottom=areaH-margin;
    if(cy-r-rim<top){
      r=Math.max(1,Math.min(r,(bottom-top)/2-rim));
      cy=Math.max(top+r+rim,Math.min(cy,bottom-r-rim));
    }
  }
  return {cx,cy,r};
}


// A classic hypotrochoid: a circle of radius 1/ratio rolls without slipping
// inside the fixed unit ring. The pen can be at any point in the small circle.
export function spiroStart(point,phase,ratio,initialDirection=0){
  const radius=1/ratio,orbit=1-radius;
  let direction=initialDirection;
  let center=toDisc(orbit,0,-direction);
  if(Math.hypot(point.x-center.x,point.y-center.y)>radius){
    direction=Math.atan2(point.y,point.x);
    center=toDisc(orbit,0,-direction);
  }
  const dx=point.x-center.x,dy=point.y-center.y;
  const scale=Math.min(1,radius/(Math.hypot(dx,dy)||1));
  return {phase,ratio,direction,dx:dx*scale,dy:dy*scale};
}
export function spiroGeometry(angle,gear){
  const t=angle-gear.phase;
  const center=toDisc(1-1/gear.ratio,0,-(gear.direction+t));
  const local=toDisc(gear.dx,gear.dy,(gear.ratio-1)*t);
  return {center,tip:{x:center.x+local.x,y:center.y+local.y}};
}
export function spiroStrokeSamples(a0,a1,gear,spacing=.002){
  const bound=1-1/gear.ratio+Math.hypot(gear.dx,gear.dy)*(gear.ratio-1);
  const count=Math.max(1,Math.ceil(Math.abs(a1-a0)*bound/spacing));
  return Array.from({length:count+1},(_,i)=>spiroGeometry(a0+(a1-a0)*i/count,gear).tip);
}
