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
