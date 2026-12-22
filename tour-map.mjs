// The navigation map uses the same walls and floor as the viewer, never image guesses.
export function mapProjection(d) {
  const scale = Math.min(216 / d.width, 144 / d.depth);
  return {scale, x: x => 120 + x * scale, z: z => 84 + z * scale};
}
export function visitable(view, allowed) {
  return !!view && Array.isArray(view.p) && view.p.length === 3 &&
    view.p.every(Number.isFinite) && allowed(view.p[0], view.p[2]);
}
export function mapMarker(d, x, z, yaw) {
  const p = mapProjection(d);
  return {x:p.x(x), y:p.z(z), angle:-yaw * 180 / Math.PI};
}
export function mapMarkup(d, solids, views, allowed) {
  const p = mapProjection(d), n = x => Number(x.toFixed(3));
  const line = w => `<line x1="${n(p.x(w.x1))}" y1="${n(p.z(w.z1))}" x2="${n(p.x(w.x2))}" y2="${n(p.z(w.z2))}" stroke="${({door:'#c45c22',window:'#227f9d'})[w.kind] || '#36584b'}" stroke-width="${Math.max(1.8,d.thickness*p.scale)}"/>`;
  let floor = `<rect x="${n(p.x(-d.width/2))}" y="${n(p.z(-d.depth/2))}" width="${n(d.width*p.scale)}" height="${n(d.depth*p.scale)}" fill="#f3eddf"/>`;
  const polygons = d.roomsReviewed ? (d.annotations || []).filter(a=>a.polygon) : [];
  if (polygons.length) floor = polygons.map(a=>`<polygon points="${a.polygon.map(v=>`${n(p.x((v.x-.5)*d.width))},${n(p.z((v.y-.5)*d.depth))}`).join(' ')}" fill="${a.kind==='wet'?'#dceef0':'#f3eddf'}"/>`).join('');
  const walls = d.version===2 ? d.walls.map(line).join('') : solids.map(s=>`<rect x="${n(p.x(s.x-s.w/2))}" y="${n(p.z(s.z-s.d/2))}" width="${n(s.w*p.scale)}" height="${n(s.d*p.scale)}" fill="#36584b"/>`).join('');
  const rooms = Object.values(views).map((r,i)=>visitable(r,allowed)?`<g transform="translate(${n(p.x(r.p[0]))} ${n(p.z(r.p[2]))})"><circle r="7" fill="#fff" stroke="#698678"/><text y="3.2" text-anchor="middle" font-size="9" font-family="sans-serif" fill="#244637">${i+1}</text></g>`:'').join('');
  return floor + walls + rooms;
}
