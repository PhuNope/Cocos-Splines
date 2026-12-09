'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {parseSvg,parseSvgPaths,parseSvgSubpaths,extractSvgPaths,parseSvgTransform,extractSvgPathRecords,exportSvg,arcCubics,MAX_SEGMENTS}=require('../src/SplineSvgConverter');
const approx=(a,b,eps=1e-7)=>assert(Math.abs(a-b)<eps,a+' differs from '+b);
const simple=parseSvg('M 0 0 L 30 0 L 30 10');
assert.equal(simple.closed,false);
assert.equal(simple.dimension,1);
assert.equal(simple.knots.length,3);
approx(simple.knots[0].tangentOut.x,10);
approx(simple.knots[1].tangentIn.x,-10);
approx(simple.knots[2].position.y,-10);
assert(simple.knots.every(k=>k.mode===4&&k.position.z===0));
const cubic=parseSvg('m 10 20 c 5 0 10 10 15 10 s 10 -10 20 -10');
assert.equal(cubic.knots.length,3);
approx(cubic.knots[0].position.y,-20);
approx(cubic.knots[1].tangentOut.x,5); // reflected outgoing c2 across knot
const quad=parseSvg('M 0 0 Q 6 6 12 0 T 24 0');
assert.equal(quad.knots.length,3);
approx(quad.knots[0].tangentOut.x,4);
approx(quad.knots[1].tangentOut.x,4);
const lines=parseSvg('M 2 3 H 8 V 7 h -3 v -2 Z',.5);
assert.equal(lines.closed,true);
assert.equal(lines.knots.length,5);
approx(lines.knots[0].position.x,1);
approx(lines.knots[0].position.y,-1.5);
const original=parseSvg('M 0 0 C 5 10 10 10 15 0 L 20 10 Z');
const svg=exportSvg(original);
assert(svg.includes('viewBox=')&&svg.includes(' C ')&&svg.includes(' Z"'));
const recovered=parseSvg(svg);
assert.equal(recovered.closed,true);
assert.equal(recovered.knots.length,original.knots.length);
for(let i=0;i<original.knots.length;i++){
  for(const name of ['position','tangentIn','tangentOut'])
    for(const axis of ['x','y','z'])
      approx(recovered.knots[i][name][axis],original.knots[i][name][axis]);
}
const xz=exportSvg({dimension:2,closed:false,knots:[
  {position:{x:0,y:100,z:3},tangentIn:{x:0,y:0,z:0},tangentOut:{x:1,y:0,z:2}},
  {position:{x:10,y:100,z:6},tangentIn:{x:-1,y:0,z:-2},tangentOut:{x:0,y:0,z:0}},
]});
assert(xz.includes('M 0 -3 C 1 -5 9 -4 10 -6'));
// Arc geometry: tangent-matched <=45-degree cubics and exact endpoints.
const quarter=parseSvg('M 10 0 A 10 10 0 0 1 0 10');
assert.equal(quarter.segments,2);assert.equal(quarter.knots.length,3);
approx(quarter.knots[1].position.x,Math.SQRT1_2*10);
approx(quarter.knots[1].position.y,-Math.SQRT1_2*10);
approx(quarter.knots[2].position.x,0);approx(quarter.knots[2].position.y,-10);
approx(quarter.knots[0].tangentOut.x,0);
assert(quarter.knots[0].tangentOut.y<0);
const circle=parseSvg('M 10 0 A 10 10 0 1 1 -10 0 A 10 10 0 1 1 10 0 Z');
assert.equal(circle.closed,true);assert.equal(circle.knots.length,8);
const relative=parseSvg('m 10 0 a 10 10 0 010 10'); // compact flags, x=0 relative
assert.equal(relative.knots.at(-1).position.x,10);
assert.equal(relative.knots.at(-1).position.y,-10);
const compact=parseSvg('M 10 0 A 10 10 0 010 10');
assert.deepEqual(compact,quarter);
const corrected=parseSvg('M 0 0 A 1 1 0 0 1 20 0');
assert.equal(corrected.segments,4);approx(corrected.knots[2].position.y,10);
const degenerate=parseSvg('M 0 0 A 0 3 0 0 1 12 0 A 2 2 0 1 1 12 0 L 18 0');
assert.equal(degenerate.segments,2);approx(degenerate.knots[0].tangentOut.x,4);
const repeated=parseSvg('M 10 0 A 10 10 0 0 1 0 10 10 10 0 0 1 -10 0');
assert.equal(repeated.segments,4);
const smooth=parseSvg('M 10 0 A 10 10 0 0 1 0 10 S -5 15 -10 10');
assert.deepEqual(smooth.knots[2].tangentOut,{x:0,y:-0,z:0});
const rotate=Math.PI/6,rx=20,ry=7;
const ep=t=>({x:rx*Math.cos(t)*Math.cos(rotate)-ry*Math.sin(t)*Math.sin(rotate),
 y:rx*Math.cos(t)*Math.sin(rotate)+ry*Math.sin(t)*Math.cos(rotate)});
const p0=ep(0),p1=ep(Math.PI/2);
for(const large of [0,1])for(const sweep of [0,1]){
 const segments=arcCubics(p0,p1,rx,ry,30,large,sweep);
 assert.equal(segments[0].a,p0);assert.equal(segments.at(-1).d,p1);
 assert.equal(segments.length,large?6:2);
 // Check normalized ellipse radial deviation against independently computed
 // expected centers for this known pair (origin or p0+p1).
 const center=large===sweep?{x:p0.x+p1.x,y:p0.y+p1.y}:{x:0,y:0};
 for(const seg of segments)for(let i=0;i<=32;i++){
  const t=i/32,w=1-t;
  const x=w*w*w*seg.a.x+3*w*w*t*seg.b.x+3*w*t*t*seg.c.x+t*t*t*seg.d.x-center.x;
  const y=w*w*w*seg.a.y+3*w*w*t*seg.b.y+3*w*t*t*seg.c.y+t*t*t*seg.d.y-center.y;
  approx(Math.hypot((x*Math.cos(rotate)+y*Math.sin(rotate))/rx,(-x*Math.sin(rotate)+y*Math.cos(rotate))/ry),1,5e-6);
 }
}
const arcRoundtrip=parseSvg(exportSvg(circle));assert.equal(arcRoundtrip.knots.length,8);
for(let i=0;i<8;i++)for(const key of ['position','tangentIn','tangentOut'])for(const axis of ['x','y','z'])
 approx(arcRoundtrip.knots[i][key][axis],circle.knots[i][key][axis]);
assert.throws(()=>parseSvg('M 0 0 '+('a 1 1 0 0 1 2 0 ').repeat(65)),/256 cubic/);
const invalid=[
  'M 0 0 A 10 10 0 2 1 20 0',
  'M 0 0 A -10 10 0 0 1 20 0',
  'M 0 0 A 10 10 0 0 1 20',
  'M 0 0 A 10 10 0 0 1 0 0',
  'M 0 0 L 1',
  'M 0 0 L 1 1 M 2 2 L 3 3',
  '<svg transform="scale(0)"><path d="M 0 0 L 2 2"/></svg>',
  '<svg><script>alert(1)</script><path d="M 0 0 L 2 2"/></svg>',
  '<svg><path d="M 0 0 L 2 2"/><path d="M 0 0 L 3 3"/></svg>',
  '<svg><rect width="20" height="20"/><path d="M 0 0 L 2 2"/></svg>',
  'M 0 0 L 1e400 0',
];
for(const input of invalid)assert.throws(()=>parseSvg(input),'Must reject '+input.slice(0,30));
assert.throws(()=>parseSvg('M 0 0 L 10 0',0));
assert.throws(()=>parseSvg('M 0 0 L 10 0',1e8));
assert.throws(()=>parseSvg('M 0 0 L 1 1 '.repeat(MAX_SEGMENTS+1)));
assert.throws(()=>exportSvg({dimension:0,knots:simple.knots}));
const multi='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g id="a" fill="none"><path d="M 0 0 L 20 0"/><g><path d="M 10 0 A 10 10 0 0 1 0 10"/></g></g><path d="M 20 20 L 30 20 L 30 30 Z"></path></svg>';
const grouped=parseSvgPaths(multi,.5);
assert.equal(grouped.splines.length,3);assert.equal(grouped.knots,8);
assert.equal(grouped.splines[2].closed,true);
approx(grouped.splines[2].knots[0].position.x,10);
approx(grouped.splines[2].knots[0].position.y,-10);
assert.equal(parseSvgPaths('M 0 0 L 1 1').splines.length,1);
assert.throws(()=>parseSvg(multi),/exactly one/);
for(const bad of [
 '<svg><path d="M 0 0 L 1 1"/><path d="M 0 0 L 2"/></svg>',
 '<svg><g transform="translate(1,)"><path d="M 0 0 L 1 1"/></g></svg>',
 '<svg><path d="M 0 0 L 1 1" style="display:none"/></svg>',
 '<svg><path d="M 0 0 L 1 1" fill="url(#x)"/></svg>',
 '<svg><path d="M 0 0 L 1 1" d="M 2 2 L 3 3"/></svg>',
 '<svg><g><path d="M 0 0 L 1 1"/></svg>',
 '<svg><path d="M 0 0 L 1 1"/></svg><svg/>',
 '<svg><path d="M 0 0 L 1 1"><path d="M 2 2 L 3 3"/></path></svg>',
 '<svg><path d="M 0 0 L 1 1 M 2 2"/></svg>',
 '<svg>'+('<path d="M 0 0 L 1 1"/>').repeat(33)+'</svg>',
 '<svg>'+('<path d="M 0 0 '+('L 1 1 ').repeat(128)+'"/>').repeat(2)+'</svg>'
])assert.throws(()=>parseSvgPaths(bad),'Reject '+bad.slice(0,80));
// Each SVG contour is independent, but relative moveto uses the true
// previous SVG current point, including the start after a closepath.
const compound='M 10 20 L 20 20 m 5 5 l 10 0 0 10 z m 5 0 a 5 5 0 0 1 5 5';
const contours=parseSvgPaths(compound);
assert.equal(contours.sourcePaths,1);assert.equal(contours.splines.length,3);
assert.deepEqual(contours.origins,[{pathIndex:0,subpathIndex:0},{pathIndex:0,subpathIndex:1},{pathIndex:0,subpathIndex:2}]);
assert.deepEqual(contours.splines.map(p=>p.closed),[false,true,false]);
assert.equal(contours.splines[1].knots[0].position.x,25);
assert.equal(contours.splines[1].knots[0].position.y,-25);
assert.equal(contours.splines[2].knots[0].position.x,30);
assert.equal(contours.splines[2].knots[0].position.y,-25);
assert.equal(contours.splines[2].knots.at(-1).position.x,35);
assert.equal(contours.splines[2].knots.at(-1).position.y,-30);
assert.throws(()=>parseSvg(compound),/Multiple SVG subpaths/);
const afterClose=parseSvgSubpaths('M 1 2 L 4 2 L 4 5 Z l 3 4');
assert.equal(afterClose.length,2);assert.equal(afterClose[0].closed,true);
assert.equal(afterClose[1].knots[0].position.x,1);assert.equal(afterClose[1].knots[0].position.y,-2);
assert.equal(afterClose[1].knots[1].position.x,4);assert.equal(afterClose[1].knots[1].position.y,-6);
const reset=parseSvgSubpaths('M 0 0 C 1 2 3 4 5 6 M 10 10 S 12 14 15 16 M 20 20 Q 22 24 25 26 M 30 30 T 35 36');
assert.equal(reset.length,4);
assert.equal(reset[1].knots[0].tangentOut.x,0);
approx(reset[1].knots[0].tangentOut.y,0);
assert.equal(reset[3].knots[0].tangentOut.x,0);
const mixed=parseSvgPaths('<svg><path d="M 0 0 L 1 1 M 2 2 L 3 3"/><path d="m 5 6 7 8"/></svg>');
assert.equal(mixed.sourcePaths,2);assert.equal(mixed.splines.length,3);
assert.deepEqual(mixed.origins,[{pathIndex:0,subpathIndex:0},{pathIndex:0,subpathIndex:1},{pathIndex:1,subpathIndex:0}]);
assert.equal(mixed.splines[2].knots[0].position.x,5);
assert.equal(mixed.splines[2].knots[1].position.x,12);
for(const bad of ['M 0 0 M 1 1 L 2 2','M 0 0 L 1 1 M 2 2','M 0 0 Z','M 0 0 L 1 1 Z Z','L 1 1',
 'M 0 0 L 1 1 '+('M 0 0 L 1 1 ').repeat(32),
 'M 0 0 '+('L 1 1 ').repeat(128)+'M 2 2 '+('L 3 3 ').repeat(128)])
 assert.throws(()=>parseSvgPaths(bad));
// SVG affine transforms: compose in list order and parent * child order.
const transformed=parseSvg('<svg transform="translate(10 20)"><g transform="scale(2 3)"><path transform="rotate(90)" d="M 1 0 C 2 0 2 1 3 1"/></g></svg>',.5);
const k0=transformed.knots[0],k1=transformed.knots[1];
approx(k0.position.x,5);approx(k0.position.y,-11.5);
approx(k1.position.x,4);approx(k1.position.y,-14.5);
approx(k0.tangentOut.x,0);approx(k0.tangentOut.y,-1.5);
approx(k1.tangentIn.x,0);approx(k1.tangentIn.y,1.5);
const order=parseSvg('<svg><path transform="translate(10,20) scale(2,3)" d="M 1 2 L 4 5"/></svg>');
approx(order.knots[0].position.x,12);approx(order.knots[0].position.y,-26);
const pivot=parseSvg('<svg><path transform="rotate(90 10 20)" d="M 11 20 L 10 21"/></svg>');
approx(pivot.knots[0].position.x,10);approx(pivot.knots[0].position.y,-21);
approx(pivot.knots[1].position.x,9);approx(pivot.knots[1].position.y,-20);
const reflected=parseSvg('<svg><path transform="matrix(-2 1 3 4 5 6)" d="M 1 2 L 3 4"/></svg>');
approx(reflected.knots[0].position.x,9);approx(reflected.knots[0].position.y,-15);
approx(reflected.knots[0].tangentOut.x,2/3);approx(reflected.knots[0].tangentOut.y,-10/3);
const skew=parseSvg('<svg><path transform="skewX(45) skewY(45)" d="M 1 2 L 3 4"/></svg>');
approx(skew.knots[0].position.x,4);approx(skew.knots[0].position.y,-3);
const inherited=parseSvgPaths('<svg><g transform="translate(20)"><path d="M 0 0 L 2 0 M 0 2 L 2 2"/><g transform="scale(-1 2)"><path d="M 1 1 L 3 1"/></g></g><path d="M 1 1 L 2 1"/></svg>');
assert.equal(inherited.splines.length,4);
assert.equal(inherited.splines[0].knots[0].position.x,20);
assert.equal(inherited.splines[1].knots[0].position.x,20);
assert.equal(inherited.splines[2].knots[0].position.x,19);
assert.equal(inherited.splines[2].knots[0].position.y,-2);
assert.equal(inherited.splines[3].knots[0].position.x,1);
const arcBase=parseSvg('M 10 0 A 10 10 0 0 1 0 10');
const arcAffine=parseSvg('<svg><path transform="matrix(2 1 -.5 3 7 9)" d="M 10 0 A 10 10 0 0 1 0 10"/></svg>');
for(let i=0;i<arcBase.knots.length;i++)for(const key of ['position','tangentIn','tangentOut']){
 const a=arcBase.knots[i][key],b=arcAffine.knots[i][key],p=key==='position';
 approx(b.x,2*a.x+.5*a.y+(p?7:0));approx(b.y,-a.x+3*a.y-(p?9:0));
}
const affineRoundtrip=parseSvg(exportSvg(arcAffine));
for(let i=0;i<arcAffine.knots.length;i++)for(const key of ['position','tangentIn','tangentOut'])for(const axis of ['x','y','z'])
 approx(affineRoundtrip.knots[i][key][axis],arcAffine.knots[i][key][axis]);
assert.deepEqual(parseSvgTransform('translate(1) scale(2)'),[2,0,0,2,1,0]);
assert.equal(extractSvgPathRecords('<svg><path d="M 0 0 L 1 1"/></svg>')[0].d,'M 0 0 L 1 1');
assert.throws(()=>extractSvgPaths('<svg><path transform="translate(1)" d="M 0 0 L 1 1"/></svg>'),/cannot discard/);
for(const invalid of ['','translate()','translate(1,)','translate(,1)','translate(1,,2)','translate(1px)','rotate(1 2)','scale(0)','matrix(1 1 1 1 0 0)','skewX(90)','matrix(1 0 0 1 1e99 0)','translate(1),','translate(1) garbage','translate(1)'.repeat(33),'scale(10000000) scale(2)'])
 assert.throws(()=>parseSvgTransform(invalid),'Reject transform '+invalid);
assert.throws(()=>parseSvg('<svg><path transform="translate(10000000)" d="M 0 0 L 1 0"/></svg>'),/coordinate out of range/);
assert.throws(()=>parseSvg('<svg><path transform="scale(2)" d="M 0 0 C 9000000 0 0 0 1 1"/></svg>'),/coordinate out of range/);
// Basic SVG geometry uses the same path/arc/transform pipeline.
const rect=parseSvg('<svg><rect x="2" y="3" width="10" height="6"/></svg>');
assert.equal(rect.closed,true);assert.equal(rect.knots.length,4);
assert.deepEqual(rect.knots.map(k=>[k.position.x,k.position.y]),[[2,-3],[12,-3],[12,-9],[2,-9]]);
const rounded=parseSvg('<svg><rect width="20" height="10" rx="2"/></svg>');
assert.equal(rounded.closed,true);assert.equal(rounded.segments,12);
approx(rounded.knots[0].position.x,2);
const ryOnly=parseSvg('<svg><rect width="20" height="10" ry="2"/></svg>');
assert.deepEqual(ryOnly,rounded);
const clamped=parseSvg('<svg><rect width="20" height="10" rx="99" ry="99"/></svg>');
assert.equal(clamped.segments,8);assert.equal(clamped.knots.length,8);
approx(clamped.knots[0].position.x,10);
assert.equal(parseSvg('<svg><rect width="10" height="10" rx="0" ry="4"/></svg>').segments,4);
const disk=parseSvg('<svg><circle cx="5" cy="6" r="3"/></svg>');
assert.equal(disk.closed,true);assert.equal(disk.knots.length,8);
approx(disk.knots[0].position.x,8);approx(disk.knots[0].position.y,-6);
const oval=parseSvg('<svg><ellipse cx="5" cy="6" rx="4" ry="2"/></svg>');
assert.equal(oval.segments,8);approx(oval.knots[2].position.x,5);approx(oval.knots[2].position.y,-8);
const lineShape=parseSvg('<svg><line x2="12" y2="9"/></svg>');
assert.equal(lineShape.closed,false);approx(lineShape.knots[0].tangentOut.x,4);approx(lineShape.knots[0].tangentOut.y,-3);
const polyline=parseSvg('<svg><polyline points="0,0 10,0 10,5"/></svg>');
assert.equal(polyline.closed,false);assert.equal(polyline.knots.length,3);
const polygon=parseSvg('<svg><polygon points="0,0 10,0 10,5 0,0"/></svg>');
assert.equal(polygon.closed,true);assert.equal(polygon.knots.length,3);
const mixedShapes='<svg><g transform="translate(10 20) scale(2 3)"><rect width="4" height="2"/><circle r="1"/></g><line x2="5"/><path d="M 7 8 L 9 10"/></svg>';
const shapeGroup=parseSvgPaths(mixedShapes,.5);
assert.equal(shapeGroup.sourcePaths,4);assert.equal(shapeGroup.splines.length,4);assert.equal(shapeGroup.knots,16);
approx(shapeGroup.splines[0].knots[0].position.x,5);approx(shapeGroup.splines[0].knots[0].position.y,-10);
approx(shapeGroup.splines[1].knots[0].position.x,6);approx(shapeGroup.splines[1].knots[0].position.y,-10);
approx(shapeGroup.splines[1].knots[2].position.y,-11.5);
assert.equal(shapeGroup.splines[2].knots[1].position.x,2.5);
assert.throws(()=>parseSvg(mixedShapes),/exactly one/);
for(const bad of [
 '<rect width="0" height="10"/>','<rect width="10" height="-1"/>','<rect width="10"/>',
 '<rect width="10" height="10" rx="-1"/>','<rect width="10em" height="10"/>',
 '<circle r="0"/>','<circle r="-1"/>','<circle r="10%"/>','<ellipse rx="3"/>',
 '<ellipse rx="3" ry="0"/>','<line/>','<polygon points="0,0 1,1"/>',
 '<polyline points="0,0 1"/>','<polyline points="0,0 1,1,"/>',
 '<polygon points="0,0 1,,1 2,2"/>','<circle r="3"><path d="M 0 0 L 1 1"/></circle>',
 '<rect width="10" height="10" style="rx:2"/>','<circle r="3" href="abc"/>',
 '<circle r="10000000" cx="10000000"/>','<circle r="1" transform="scale(0)"/>',
 ('<circle r="1"/>').repeat(33)
])assert.throws(()=>parseSvgPaths('<svg>'+bad+'</svg>'),'Reject shape '+bad.slice(0,80));
// Viewport is explicit opt-in: original user-space coordinates remain default.
const viewport='<svg width="200px" height="100" viewBox="10 20 50 50"><path d="M 10 20 C 20 20 40 50 60 70"/></svg>';
const rawViewport=parseSvg(viewport),mappedViewport=parseSvg(viewport,1,true);
assert.equal(rawViewport.knots[0].position.x,10);assert.equal(rawViewport.knots[0].position.y,-20);
assert.equal(mappedViewport.knots[0].position.x,50);assert.equal(mappedViewport.knots[0].position.y,-0);
assert.equal(mappedViewport.knots[1].position.x,150);assert.equal(mappedViewport.knots[1].position.y,-100);
approx(mappedViewport.knots[0].tangentOut.x,20);approx(mappedViewport.knots[1].tangentIn.y,40);
const stretched=parseSvg(viewport.replace('<svg ','<svg preserveAspectRatio="none" '),.5,true);
assert.equal(stretched.knots[0].position.x,0);assert.equal(stretched.knots[1].position.x,100);
assert.equal(stretched.knots[1].position.y,-50);approx(stretched.knots[0].tangentOut.x,20);
for(const x of ['Min','Mid','Max'])for(const y of ['Min','Mid','Max'])for(const mode of ['meet','slice']){
 const f={Min:0,Mid:.5,Max:1},s=mode==='meet'?2:4;
 const src=viewport.replace('<svg ','<svg preserveAspectRatio="x'+x+'Y'+y+' '+mode+'" ');
 const got=parseSvg(src,1,true);
 approx(got.knots[0].position.x,(200-50*s)*f[x]);
 approx(got.knots[0].position.y,-(100-50*s)*f[y]);
 approx(got.knots[1].position.x,(200-50*s)*f[x]+50*s);
 approx(got.knots[1].position.y,-((100-50*s)*f[y]+50*s));
}
const fallback=parseSvg('<svg viewBox="-10 -20 100 80"><line x1="-10" y1="-20" x2="90" y2="60"/></svg>',1,true);
approx(fallback.knots[0].position.x,0);approx(fallback.knots[0].position.y,0);
approx(fallback.knots[1].position.x,100);approx(fallback.knots[1].position.y,-80);
const nestedViewport='<svg width="200" height="100" viewBox="0 0 100 50" transform="translate(5 7)"><g transform="translate(10 5)"><rect width="20" height="10"/></g><path d="M 0 0 L 5 5"/></svg>';
const nv=parseSvgPaths(nestedViewport,1,true);
assert.equal(nv.splines.length,2);
approx(nv.splines[0].knots[0].position.x,25);approx(nv.splines[0].knots[0].position.y,-17);
approx(nv.splines[1].knots[0].position.x,5);approx(nv.splines[1].knots[0].position.y,-7);
assert.deepEqual(parseSvg('M 0 0 L 3 4',1,true),parseSvg('M 0 0 L 3 4'));
assert.deepEqual(parseSvg('<svg width="200" height="100"><line x2="3" y2="4"/></svg>',1,true),parseSvg('M 0 0 L 3 4'));
for(const attrs of ['viewBox="0 0 0 10"','viewBox="0 0 10 -1"','viewBox="0 0 10"','viewBox="0 0 10 10 20 20"',
 'viewBox="0 0 10 10,"','viewBox="0 0 10 10" width="100%"','viewBox="0 0 10 10" height="0"',
 'viewBox="0 0 10 10" width="2em"','preserveAspectRatio="xMidYMid invalid"','preserveAspectRatio="defer xMidYMid"',
 'viewBox="0 0 .000000001 1" width="10000000" preserveAspectRatio="none"'])
 assert.throws(()=>parseSvg('<svg '+attrs+'><line x2="1" y2="1"/></svg>',1,true),'Reject viewport '+attrs);
assert.throws(()=>parseSvg(viewport,1,'true'),/Boolean/);

 // Absolute length attributes are normalized before SVG transform/viewBox
 // and the final user-selected units-per-pixel scaling. Path d, points,
 // viewBox and transform argument grammars remain unitless.
 {
 const approxLength=(actual,expected)=>approx(actual,expected,1e-6);
 const lengths=['96px','25.4mm','2.54cm','1in','72pt','6pc','101.6Q','9.6e1PX','96'];
 for(const value of lengths){
  const data=parseSvg('<svg><line x1="-1in" y1="-.5in" x2="'+value+'" y2="12pt"/></svg>');
  approxLength(data.knots[0].position.x,-96);approxLength(data.knots[0].position.y,48);
  approxLength(data.knots[1].position.x,96);approxLength(data.knots[1].position.y,-16);
  approxLength(data.knots[0].tangentOut.x,64);
 }
 const shape=parseSvg('<svg><rect x="1pc" y="-12pt" width="1in" height="25.4mm"/></svg>',.01);
 assert(shape.closed);assert.equal(shape.knots.length,4);
 approxLength(shape.knots[0].position.x,.16);approxLength(shape.knots[0].position.y,.16);
 approxLength(shape.knots[2].position.x,1.12);approxLength(shape.knots[2].position.y,-.8);
 const ellipse=parseSvg('<svg><ellipse cx="1in" cy="12pt" rx="2pc" ry="6pt"/></svg>');
 approxLength(ellipse.knots[0].position.x,128);approxLength(ellipse.knots[0].position.y,-16);
 const round=parseSvg('<svg><rect width="1in" height="1in" rx="1pc"/></svg>');
 const numeric=parseSvg('<svg><rect width="96" height="96" rx="16"/></svg>');
 assert.deepEqual(round,numeric);
 const view='<svg width="2in" height="72pt" viewBox="0 0 100 50"><line x2="25.4mm" y2="16px"/></svg>';
 const mapped=parseSvg(view,.5,true),unmapped=parseSvg(view,.5,false);
 approxLength(mapped.knots[1].position.x,92.16);approxLength(mapped.knots[1].position.y,-15.36);
 approxLength(unmapped.knots[1].position.x,48);approxLength(unmapped.knots[1].position.y,-8);
 const nested=parseSvg('<svg><svg x="-1pc" y="12pt" width="1in" height="72pt" viewBox="0 0 24 24"><line x2="24" y2="24"/></svg></svg>',1,true);
 approxLength(nested.knots[0].position.x,-16);approxLength(nested.knots[0].position.y,-16);
 approxLength(nested.knots[1].position.x,80);approxLength(nested.knots[1].position.y,-112);
 const instance=parseSvgPaths('<svg><defs><symbol id="s" viewBox="0 0 12 12"><line x2="12" y2="12"/></symbol><line id="p" x2="1in"/></defs><use href="#s" width="1in" height="6pc" x="1pc" y="12pt"/><use href="#p" x="-25.4mm" transform="scale(2)"/></svg>',1,true);
 approxLength(instance.splines[0].knots[0].position.x,16);approxLength(instance.splines[0].knots[1].position.x,112);
 approxLength(instance.splines[0].knots[1].position.y,-112);approxLength(instance.splines[1].knots[0].position.x,-192);
 approxLength(instance.splines[1].knots[1].position.x,0);
 for(const v of ['10%','1em','1rem','1vw','1vh','auto','calc(1px)','1 cm','1pxpx','1e999px','1000000in','NaN','Infinity','1furlong'])
  assert.throws(()=>parseSvg('<svg><line x2="'+v+'"/></svg>'),v);
 for(const bad of [
  '<svg><rect width="-1mm" height="1in"/></svg>',
  '<svg><circle r="0pt"/></svg>',
  '<svg><path d="M 0 0 L 1in 2"/></svg>',
  '<svg><polyline points="0,0 1cm,2"/></svg>',
  '<svg viewBox="0 0 1cm 10"><line x2="1"/></svg>',
  '<svg><line x2="1" transform="translate(1cm)"/></svg>',
  '<svg><svg width="1em" height="1in"><line x2="1"/></svg></svg>',
  '<svg><symbol id="s" viewBox="0 0 1 1"><line x2="1"/></symbol><use href="#s" width="1in" height="0pt"/></svg>',
  '<svg><line id="p" x2="1"/><use href="#p" width="1in" height="1in"/></svg>'
 ])assert.throws(()=>parseSvgPaths(bad,1,true),bad.slice(0,100));
 }


 // Descriptive metadata is ignored, never expanded into geometry.
 {
 const plain='<svg><defs><path id="road" d="M 0 0 C 1 2 3 4 5 6"/></defs><use href="#road" x="4"/><line x2="2"/></svg>';
 const decorated='<svg xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:cc="http://creativecommons.org/ns#"><title id="doc-title">Road &amp; path &#x1F680;</title><desc xml:lang="vi">Mô tả &lt;path&gt; <!-- ignored --></desc><metadata><rdf:RDF><cc:Work rdf:about=""><dc:format>image/svg+xml</dc:format><dc:title>Road</dc:title><dc:creator><cc:Agent><dc:title>Author</dc:title></cc:Agent></dc:creator><cc:license rdf:resource="https://creativecommons.org/licenses/by/4.0/"/></cc:Work></rdf:RDF></metadata><defs><path id="road" d="M 0 0 C 1 2 3 4 5 6"><title>Curve</title></path></defs><use href="#road" x="4"><desc>Instance</desc></use><line x2="2"/></svg>';
 assert.deepEqual(parseSvgPaths(decorated),parseSvgPaths(plain));
 const local='<svg><metadata xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:RDF><rdf:Description rdf:about=""><dc:subject xmlns:dc="http://purl.org/dc/elements/1.1/"><rdf:Bag><rdf:li>Road</rdf:li></rdf:Bag></dc:subject></rdf:Description></rdf:RDF></metadata><title/><desc>Plain text</desc><line x2="3"/></svg>';
 assert.deepEqual(parseSvg(local),parseSvg('M 0 0 L 3 0'));
 assert.deepEqual(parseSvg('<svg><metadata>inert &quot;metadata&quot;</metadata><line x2="3"/></svg>'),parseSvg('M 0 0 L 3 0'));
 for(const bad of [
  '<title>outside</title><svg><line x2="1"/></svg>',
  '<svg><line x2="1"/></svg><desc>outside</desc>',
  '<svg><metadata/><title>only metadata</title></svg>',
  '<svg><title><line x2="1"/></title><line x2="2"/></svg>',
  '<svg><metadata><path d="M 0 0 L 1 1"/></metadata><line x2="1"/></svg>',
  '<svg><metadata><script>alert(1)</script></metadata><line x2="1"/></svg>',
  '<svg><metadata><rdf:RDF/></metadata><line x2="1"/></svg>',
  '<svg xmlns:rdf="https://wrong.invalid"><line x2="1"/></svg>',
  '<svg><metadata xmlns:foo="https://example.invalid"><foo:bar/></metadata><line x2="1"/></svg>',
  '<svg><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"/><dc:title rdf:about=""/></metadata><line x2="1"/></svg>',
  '<svg><title onclick="alert(1)">Text</title><line x2="1"/></svg>',
  '<svg><title id="same">Title</title><line id="same" x2="1"/></svg>',
  '<svg><line id="same" x2="1"/><desc id="same">Desc</desc></svg>',
  '<svg><metadata id="m"/><use href="#m"/><line x2="1"/></svg>',
  '<svg><title>&custom;</title><line x2="1"/></svg>',
  '<svg><title>&#0;</title><line x2="1"/></svg>',
  '<svg><title>&#xD800;</title><line x2="1"/></svg>',
  '<svg><title>&#x110000;</title><line x2="1"/></svg>',
  '<svg><metadata><![CDATA[foo]]></metadata><line x2="1"/></svg>',
  '<svg><metadata><?xml-stylesheet href="x"?></metadata><line x2="1"/></svg>',
  '<svg><desc>unclosed</title><line x2="1"/></svg>',
  '<svg><desc><!--bad--comment--></desc><line x2="1"/></svg>',
  '<svg>'+('<title/>').repeat(4096)+'<line x2="1"/></svg>',
  '<svg>'+('<g>').repeat(15)+'<title/>'+('</g>').repeat(15)+'<line x2="1"/></svg>'
 ])assert.throws(()=>parseSvgPaths(bad),bad.slice(0,90));
 }


 // Symbol instances each own a viewport. The definition is never emitted
 // directly, and its definition-site ancestor transforms do not leak.
 {
 const svg='<svg><defs><g transform="translate(900 900)"><symbol id="road" viewBox="10 20 10 10"><path d="M 10 20 C 12 20 18 30 20 30"/></symbol></g></defs><use href="#road" x="5" y="7" width="40" height="20"/><use href="#road" x="100" width="20px" height="40px"/></svg>';
 const result=parseSvgPaths(svg,1,true);
 assert.equal(result.splines.length,2);
 const [a,b]=result.splines[0].knots,[c,d]=result.splines[1].knots;
 approx(a.position.x,15);approx(a.position.y,-7);
 approx(b.position.x,35);approx(b.position.y,-27);
 approx(a.tangentOut.x,4);approx(b.tangentIn.x,-4);
 approx(c.position.x,100);approx(c.position.y,-10);
 approx(d.position.x,120);approx(d.position.y,-30);
 assert.throws(()=>parseSvgPaths(svg),/opt-in viewport/);
 const stretch=parseSvg('<svg width="100" height="100" viewBox="0 0 50 50"><symbol id="s" viewBox="0 0 10 10" preserveAspectRatio="none" transform="translate(1 2)"><g transform="translate(1 1)"><path d="M 0 0 C 1 2 3 4 5 6"/></g></symbol><use href="#s" x="3" y="4" width="20" height="30" transform="scale(2)"/></svg>',1,true);
 // root scale 2 * use scale 2 * (placement + symbol translation + mapped child).
 approx(stretch.knots[0].position.x,24);approx(stretch.knots[0].position.y,-36);
 approx(stretch.knots[1].position.x,64);approx(stretch.knots[1].position.y,-108);
 approx(stretch.knots[0].tangentOut.x,8);approx(stretch.knots[0].tangentOut.y,-24);
 const slice=parseSvg('<svg><symbol id="s" viewBox="0 0 10 10" preserveAspectRatio="xMaxYMin slice"><line x2="10" y2="10"/></symbol><use href="#s" width="10" height="20"/></svg>',1,true);
 approx(slice.knots[0].position.x,-10);approx(slice.knots[1].position.x,10);
 approx(slice.knots[1].position.y,-20);
 const nested=parseSvg('<svg><defs><symbol id="inner" viewBox="0 0 2 2"><line x2="2"/></symbol><symbol id="outer" viewBox="0 0 10 10"><use href="#inner" x="1" y="2" width="4" height="4"/></symbol></defs><use href="#outer" x="5" width="20" height="20"/></svg>',1,true);
 approx(nested.knots[0].position.x,7);approx(nested.knots[0].position.y,-4);
 approx(nested.knots[1].position.x,15);approx(nested.knots[1].position.y,-4);
 const hidden=parseSvg('<svg><symbol id="s" viewBox="0 0 10 10"><circle r="2"/></symbol><line x2="3"/></svg>',1,true);
 approx(hidden.knots[1].position.x,3);
 const base='<symbol id="s" viewBox="0 0 10 10"><line x2="1"/></symbol>';
 for(const bad of [
  '<svg>'+base+'<use href="#s"/></svg>',
  '<svg>'+base+'<use href="#s" width="10"/></svg>',
  '<svg>'+base+'<use href="#s" width="10%" height="10"/></svg>',
  '<svg>'+base+'<use href="#s" width="0" height="10"/></svg>',
  '<svg>'+base+'<use href="#s" width="10" height="-1"/></svg>',
  '<svg><symbol id="s"><line x2="1"/></symbol><line x2="2"/></svg>',
  '<svg><symbol viewBox="0 0 10 10"><line x2="1"/></symbol><line x2="2"/></svg>',
  '<svg><symbol id="s" viewBox="0 0 0 10"><line x2="1"/></symbol><line x2="2"/></svg>',
  '<svg><symbol id="s" viewBox="0 0 10 10" preserveAspectRatio="bad"><line x2="1"/></symbol><line x2="2"/></svg>',
  '<svg><symbol id="s" viewBox="0 0 10 10"><use href="#s" width="10" height="10"/></symbol><line x2="1"/></svg>',
  '<svg><line id="p" x2="1"/><use href="#p" width="10" height="10"/></svg>',
  '<svg>'+base+('<use href="#s" width="10" height="10"/>').repeat(33)+'</svg>'
 ])assert.throws(()=>parseSvgPaths(bad,1,true),bad.slice(0,100));
 }


 // Local reusable geometry: definition site is not rendered, and each
 // instance composes its own transform and translation with target local.
 {
 const defs='<svg><defs><g transform="translate(100 200)"><path id="curve" transform="scale(2 3)" d="M 1 2 C 2 2 3 4 4 5"/></g></defs><use href="#curve" x="10" y="20" transform="scale(2)"/><use href="#curve" x="-2px"/></svg>';
 const reused=parseSvgPaths(defs);
 assert.equal(reused.sourcePaths,2);assert.equal(reused.splines.length,2);
 const [a,b]=reused.splines[0].knots;
 approx(a.position.x,24);approx(a.position.y,-52);
 approx(b.position.x,36);approx(b.position.y,-70);
 approx(a.tangentOut.x,4);approx(a.tangentOut.y,0);
 approx(b.tangentIn.x,-4);approx(b.tangentIn.y,6);
 approx(reused.splines[1].knots[0].position.x,0);
 approx(reused.splines[1].knots[0].position.y,-6);
 assert.throws(()=>parseSvg(defs),/exactly one/);
 const forward='<svg xmlns:xlink="http://www.w3.org/1999/xlink"><use xlink:href="#group" x="5"/><defs><g id="group" transform="translate(2 3)"><line x2="4"/><use href="#later" y="7"/></g><circle id="later" r="2"/></defs></svg>';
 const group=parseSvgPaths(forward);
 assert.equal(group.splines.length,2);
 approx(group.splines[0].knots[0].position.x,7);
 approx(group.splines[0].knots[0].position.y,-3);
 approx(group.splines[1].knots[0].position.x,9);
 approx(group.splines[1].knots[0].position.y,-10);
 assert(group.splines[1].closed);
 const visible=parseSvgPaths('<svg><g transform="translate(10)"><line id="p" x2="2"/></g><use href="#p" x="30"/></svg>');
 approx(visible.splines[0].knots[0].position.x,10);
 approx(visible.splines[1].knots[0].position.x,30);
 const nestedUse=parseSvg('<svg width="100" height="100" viewBox="0 0 50 50"><defs><line id="p" x2="1"/></defs><svg x="5" width="20" height="20" viewBox="0 0 10 10"><use href="#p" x="2"/></svg></svg>',1,true);
 approx(nestedUse.knots[0].position.x,18);approx(nestedUse.knots[1].position.x,22);
 assert.deepEqual(parseSvg('<svg><defs><line id="p" x2="2"/></defs><use href="#p"/></svg>'),parseSvg('M 0 0 L 2 0'));
 for(const bad of [
  '<svg><defs><line id="p" x2="1"/></defs></svg>',
  '<svg><line id="p" x2="1"/><line id="p" x2="2"/></svg>',
  '<svg><use href="#missing"/></svg>',
  '<svg><defs id="d"><line x2="1"/></defs><use href="#d"/></svg>',
  '<svg id="root"><use href="#root"/></svg>',
  '<svg><use id="a" href="#a"/></svg>',
  '<svg><defs><g id="a"><use href="#b"/></g><g id="b"><use href="#a"/></g></defs><line x2="1"/></svg>',
  '<svg><use href="other.svg#p"/></svg>',
  '<svg><use href="https://example.invalid/a.svg#p"/></svg>',
  '<svg><use href="#p" xlink:href="#p"/><line id="p" x2="1"/></svg>',
  '<svg><use xlink:href="#p"/><line id="p" x2="1"/></svg>',
  '<svg xmlns:xlink="bad"><line x2="1"/></svg>',
  '<svg><use href="#p" x="10%"/><line id="p" x2="1"/></svg>',
  '<svg><use href="#p" width="10"/><line id="p" x2="1"/></svg>',
  '<svg><use href="#p"><line x2="1"/></use><line id="p" x2="1"/></svg>',
  '<svg><defs><line id="p" x2="1"/></defs>'+('<use href="#p"/>').repeat(33)+'</svg>',
  '<svg><defs>'+Array.from({length:33},(_,i)=>'<use id="r'+i+'" href="#r'+(i+1)+'"/>').join('')+'<line id="r33" x2="1"/></defs><use href="#r0"/></svg>',
  '<svg>'+('<g/>').repeat(4096)+'<line x2="1"/></svg>'
 ])assert.throws(()=>parseSvgPaths(bad),bad.slice(0,80));
 // A shared empty group can cause exponential visits without emitting
 // geometry, so bound expansion work separately from the drawable limit.
 const chain='<svg><defs><g id="g0"/>'+Array.from({length:13},(_,i)=>'<g id="g'+(i+1)+'"><use href="#g'+i+'"/><use href="#g'+i+'"/></g>').join('')+'</defs><use href="#g13"/><line x2="1"/></svg>';
 assert.throws(()=>parseSvgPaths(chain),/4096 visits/);
 }


 // Real exported XML wrappers are accepted without interpreting their contents.
 {
 const plain='<svg xmlns="http://www.w3.org/2000/svg"><g transform="translate(3 4)"><path d="M 0 0 C 1 2 3 4 5 6"/></g><line x2="2"/></svg>';
 const wrapped='\uFEFF<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n<!-- Exported by design tool: <script>ignored</script> -->'+
  '<svg xmlns="http://www.w3.org/2000/svg"><!-- fake </svg> -->'+
  '<g transform="translate(3 4)"><!-- <path d="invalid"/> -->'+
  '<path d="M 0 0 C 1 2 3 4 5 6"><!-- ignored --></path></g><line x2="2"/></svg><!-- end -->';
 assert.deepEqual(parseSvgPaths(wrapped),parseSvgPaths(plain));
 assert.deepEqual(extractSvgPathRecords(wrapped),extractSvgPathRecords(plain));
 const one='<svg><path d="M 0 0 L 1 2"/></svg>';
 for(const prefix of ['<?xml version="1.0"?>','<?xml version = \'1.0\' encoding = \'utf-8\' standalone = "yes" ?>',
  ' \uFEFF<?xml version="1.0" standalone="no"?>\n','<!-- leading -->\n','<!---->'])
  assert.deepEqual(parseSvg(prefix+one+'<!-- trailing -->'),parseSvg(one));
 assert.deepEqual(parseSvg('\uFEFF M 0 0 L 1 2'),parseSvg('M 0 0 L 1 2'));
 // All XML wrappers are counted toward the existing source length limit.
 assert.throws(()=>parseSvg('<!--'+'x'.repeat(200000)+'-->'+one),/200 KB/);
 for(const bad of [
  '<?xml version="1.1"?>'+one,'<?xml version="1.0" encoding="UTF-16"?>'+one,
  '<?xml encoding="UTF-8" version="1.0"?>'+one,'<?xml version="1.0" standalone="maybe"?>'+one,
  '<?xml version="1.0" version="1.0"?>'+one,'<?xml version="1.0" extra="x"?>'+one,
  '<?xml version="1.0"?><?xml version="1.0"?>'+one,
  '<!-- before --><?xml version="1.0"?>'+one,one+'<?xml version="1.0"?>',
  '<?xml-stylesheet href="https://example.invalid/a.css"?>'+one,
  '<!DOCTYPE svg>'+one,'<!DOCTYPE svg [<!ENTITY e SYSTEM "file:///secret">]>'+one,
  '<svg><![CDATA[<path d="M 0 0 L 1 2"/>]]></svg>',
  '<svg><g><?other test?><line x2="1"/></g></svg>',
  '<!-- broken'+one,'<!-- bad--comment -->'+one,'<!-- bad--->'+one,
  '<!-- nested <!-- comment --> -->'+one,'<!-- only comment -->',
  '<svg><pa<!--split-->th d="M 0 0 L 1 2"/></svg>',
  '<svg><path d="M 0 0 <!-- split --> L 1 2"/></svg>',
  '<svg><path <!-- attr --> d="M 0 0 L 1 2"/></svg>',
  '<svg><path d="M 0 0 &amp; L 1 2"/></svg>',
  '<svg><!-- \x00 --><line x2="1"/></svg>',one+'<!-- end -->'+one
 ])assert.throws(()=>parseSvgPaths(bad),bad.slice(0,80));
 }


 // Nested SVG viewports compose outer transform, viewport translation,
 // viewBox and child transforms. Coordinates are flattened, never clipped.
 {
 const nested='<svg width="200" height="100" viewBox="0 0 100 50"><g transform="translate(3 4)"><svg x="10px" y="5" width="40" height="20" viewBox="10 20 10 10" transform="translate(2 1)"><path d="M 10 20 C 12 20 18 30 20 30"/></svg><line x2="1" y2="1"/></g></svg>';
 const result=parseSvgPaths(nested,1,true);
 assert.equal(result.splines.length,2);
 const [a,b]=result.splines[0].knots;
 // root scale 2; child meet scale 2 with 10 units horizontal centering.
 approx(a.position.x,50);approx(a.position.y,-20);
 approx(b.position.x,90);approx(b.position.y,-60);
 approx(a.tangentOut.x,8);approx(a.tangentOut.y,0);
 approx(b.tangentIn.x,-8);approx(b.tangentIn.y,0);
 approx(result.splines[1].knots[0].position.x,6);
 approx(result.splines[1].knots[0].position.y,-8);
 assert.throws(()=>parseSvgPaths(nested),/opt-in viewport/);
 const deep=parseSvg('<svg><svg x="-2" y="3" width="20" height="10"><g transform="scale(2)"><svg x="4" y="5" width="8" height="4" viewBox="0 0 2 2" preserveAspectRatio="none"><line x1="1" y1="1" x2="2" y2="2"/></svg></g></svg></svg>',.5,true);
 approx(deep.knots[0].position.x,7);approx(deep.knots[0].position.y,-8.5);
 approx(deep.knots[1].position.x,11);approx(deep.knots[1].position.y,-10.5);
 const slice=parseSvg('<svg><svg width="10" height="20" viewBox="0 0 10 10" preserveAspectRatio="xMidYMid slice"><line x2="10" y2="10"/></svg></svg>',1,true);
 approx(slice.knots[0].position.x,-5);approx(slice.knots[1].position.x,15);
 approx(slice.knots[1].position.y,-20);
 const empty=parseSvg('<svg><svg width="5" height="5"/><line x2="3"/></svg>',1,true);
 approx(empty.knots[1].position.x,3);
 for(const attrs of ['width="10"','height="10"','width="100%" height="10"','width="0" height="10"',
  'width="10" height="-1"','width="10" height="10" x="5%"','width="10" height="10" y="2em"',
  'width="10" height="10" viewBox="0 0 0 1"','width="10" height="10" transform="scale(0)"'])
   assert.throws(()=>parseSvg('<svg><svg '+attrs+'><line x2="1"/></svg></svg>',1,true),attrs);
 for(const bad of ['<svg><svg width="10" height="10"><line x2="1"/></svg>',
  '<svg><path d="M 0 0 L 1 1"><svg width="10" height="10"><line x2="1"/></svg></path></svg>',
  '<svg><svg width="10" height="10"><line x2="1"/></svg></svg><svg><line x2="1"/></svg>',
  '<svg>'+('<svg width="10" height="10">').repeat(16)+'<line x2="1"/>'+('</svg>').repeat(17),
  '<svg><svg width="10" height="10">'+('<line x2="1"/>').repeat(33)+'</svg></svg>'])
   assert.throws(()=>parseSvgPaths(bad,1,true));
 }

// Group export must preserve World positions and linear tangents, not
// simply concatenate each spline's local SVG text.
const {exportSvgGroup,collectSvgGroupGeometry}=require('../src/SplineSvgConverter');
const worldA=[2,0,0,0,0,3,0,0,0,0,1,0,10,20,7,1];
const worldB=[0,1,0,0,-1,0,0,0,0,0,1,0,40,50,7,1];
const ea={...simple,matrix:worldA},eb={...simple,matrix:worldB};
const eg=exportSvgGroup([ea,eb]),back=parseSvgPaths(eg.svg);
assert.equal(eg.paths,2);assert.equal(eg.knots,6);assert.equal(eg.planeOffset,7);
approx(back.splines[0].knots[0].position.x,10);approx(back.splines[0].knots[0].position.y,20);
approx(back.splines[0].knots[0].tangentOut.x,20);
approx(back.splines[1].knots[0].position.x,40);approx(back.splines[1].knots[0].position.y,50);
approx(back.splines[1].knots[0].tangentOut.y,10);
const elevated=worldB.slice();elevated[14]=8;
assert.throws(()=>exportSvgGroup([ea,{...eb,matrix:elevated}]),/coplanar/);
const tilted=worldB.slice();tilted[2]=1;
assert.throws(()=>exportSvgGroup([ea,{...eb,matrix:tilted}]),/coplanar/);
assert.throws(()=>exportSvgGroup([ea,{...eb,dimension:2}]),/same XY2D/);
assert.throws(()=>exportSvgGroup(Array(33).fill(ea)),/32 splines/);
const matrixObject=m=>Object.fromEntries(m.map((v,i)=>['m'+String(i).padStart(2,'0'),v]));
const rootA={uuid:'A',components:[{kind:'Splines.SplineContainer'}],children:[],worldMatrix:matrixObject(worldA)};
const rootB={uuid:'B',components:[{kind:'Splines.SplineContainer'}],children:[],worldMatrix:matrixObject(worldB)};
const groupNode={uuid:'G',components:[],children:[rootA,rootB]};
const resolveNode=id=>({A:rootA,B:rootB,G:groupNode})[id];
const collect=ids=>collectSvgGroupGeometry(ids,resolveNode,c=>c.kind,()=>({ok:true,...simple}));
assert.equal(collect(['G','A']).svg,eg.svg);
assert.equal(collect(['B','A']).paths,2);
assert.throws(()=>collect(['missing']),/unavailable/);
rootB.components[0].enabled=false;assert.throws(()=>collect(['G']),/disabled/);rootB.components[0].enabled=true;
const calls=[];
let selection=['selected-spline'],created=0,failPosition=false,failPositionAfter=0,removed=0,shots=0;
global.Editor={
 Selection:{getSelected(){return selection;},clear(){selection=[];},select(_type,id){selection=[id];}},
 Message:{request:async (channel,method,payload)=>{
   assert.equal(channel,'scene');calls.push([method,payload]);
   if(method==='query-component-has-script')return true;
   if(method==='execute-scene-script'){
     if(payload.method==='querySpline')return {found:true,rootUuid:'selected-spline',parentUuid:'parent',knots:simple.knots};
     if(payload.method==='querySvgGeometry')return {ok:true,dimension:1,closed:true,knots:original.knots};
     if(payload.method==='querySvgGroupGeometry')return {ok:true,...eg};
     if(payload.method==='refreshPreview')return {ok:true};
     throw Error('Unexpected scene method: '+payload.method);
   }
   if(method==='create-node')return 'svg-node-'+(++created);
   if(method==='create-component')return true;
   if(method==='query-node')return {__comps__:[{type:'Splines.SplineKnot',value:{
       mode:{type:'Enum'},tangentIn:{type:'cc.Vec3'},tangentOut:{type:'cc.Vec3'},
       tangentsInKnotSpace:{type:'Boolean'}
   }}]};
   if(method==='set-property'){
     if(payload.path==='position'&&failPositionAfter>0&&--failPositionAfter===0)return false;
     if(failPosition&&payload.path==='position'){failPosition=false;return false;}
     return true;
   }
   if(method==='snapshot'){shots++;return true;}
   if(method==='remove-node'){removed++;return true;}
   throw Error('Unexpected editor message: '+method);
 }}
};
const methods=require(path.resolve(__dirname,'../dist/main.js')).methods;
(async()=>{
    let result=await methods.exportSVG();
    assert(result.ok,result.error);
    assert.deepEqual(parseSvg(result.svg).knots.length,original.knots.length);
    assert.equal(shots,0,'Export is read-only');
    assert.equal(created,0,'Export creates no Node');
    result=await methods.importSVG('M 0 0 L 100 0',.1);
    assert(result.ok,result.error);
    assert.equal(result.knots,2);
    assert.equal(shots,1,'Import creates one snapshot');
    assert(calls.some(x=>x[0]==='set-property'&&x[1].path==='__comps__.0.dimension'&&x[1].dump.value===1));
    assert(calls.some(x=>x[0]==='set-property'&&x[1].path==='__comps__.0.tangentsInKnotSpace'&&x[1].dump.value===false));
    assert(calls.some(x=>x[0]==='set-property'&&x[1].path==='position'&&x[1].dump.value.x===10));
    result=await methods.importSVG('M 0 0 L 5 0 Z');
    assert(result.ok&&result.closed);
    assert.equal(shots,2);
    assert(calls.some(x=>x[0]==='set-property'&&x[1].path==='__comps__.0.closed'&&x[1].dump.value===true));
    result=await methods.importSVG('M 10 0 A 10 10 0 0 1 0 10');
    assert(result.ok,result.error);assert.equal(result.knots,3);assert.equal(shots,3);
    const count=created,previous=shots;
    result=await methods.importSVG('M 0 0 A 5 5 0 2 0 1 1');
    assert.equal(result.ok,false);
    assert.equal(created,count,'Invalid paths must not create Nodes');
    assert.equal(shots,previous,'Invalid paths must not snapshot');
    selection=['selected-spline'];failPosition=true;
    result=await methods.importSVG('M 0 0 L 5 5');
    assert.equal(result.ok,false);
    assert.equal(removed,1,'Partial import must clean created root');
    assert.equal(shots,previous,'Partial import must not snapshot');
    selection=['selected-spline'];
    const beforeGroup=created,beforeGroupShots=shots,beforeGroupRemoved=removed;
    result=await methods.importSVGGroup(multi,.5);
    assert(result.ok,result.error);assert.equal(result.paths,3);assert.equal(result.knots,8);
    assert.equal(shots,beforeGroupShots+1);
    assert.equal(created,beforeGroup+12); // group + 3 spline roots + 8 knots
    assert.equal(result.roots.length,3);assert.equal(selection[0],result.root);
    assert(calls.filter(x=>x[0]==='create-node'&&x[1].parent===result.root).length===3);
    selection=['selected-spline'];
    const invalidCount=created;
    result=await methods.importSVGGroup('<svg><path d="M 0 0 L 1 1"/><path d="M 0 0 L 2"/></svg>');
    assert.equal(result.ok,false);assert.equal(created,invalidCount);assert.equal(shots,beforeGroupShots+1);
    failPositionAfter=3; // fail in second path, remove group including first
    result=await methods.importSVGGroup(multi);
    assert.equal(result.ok,false);assert.equal(removed,beforeGroupRemoved+1);
    assert.equal(shots,beforeGroupShots+1);
    assert.equal(calls.filter(x=>x[0]==='remove-node').at(-1)[1].uuid,'svg-node-'+(invalidCount+1));
    selection=['selected-spline'];
    const subpathShots=shots;
    result=await methods.importSVGGroup('<svg><path d="M 0 0 L 1 1 M 2 2 L 3 3"/><path d="M 5 6 L 7 8"/></svg>');
    assert(result.ok,result.error);assert.equal(result.paths,3);assert.equal(result.sourcePaths,2);
    assert.equal(shots,subpathShots+1);
    assert.deepEqual(calls.filter(x=>x[0]==='create-node'&&x[1].parent===result.root).map(x=>x[1].name),
        ['SVG Path 01 · Subpath 01','SVG Path 01 · Subpath 02','SVG Path 02']);
    selection=['selected-spline'];
    const invalidSubpathCount=created;
    result=await methods.importSVGGroup('M 0 0 L 1 1 M 2 2');
    assert.equal(result.ok,false);assert.equal(created,invalidSubpathCount);assert.equal(shots,subpathShots+1);
    selection=['selected-spline'];
    const transformShots=shots,transformCount=created,callStart=calls.length;
    result=await methods.importSVGGroup('<svg><g transform="translate(10 20)"><path transform="scale(2 3)" d="M 1 2 L 4 5"/></g></svg>');
    assert(result.ok,result.error);assert.equal(shots,transformShots+1);
    assert.equal(created,transformCount+4);
    assert(calls.slice(callStart).some(x=>x[0]==='set-property'&&x[1].path==='position'&&x[1].dump.value.x===12&&x[1].dump.value.y===-26));
    selection=['selected-spline'];
    const singularCount=created;
    result=await methods.importSVGGroup('<svg><path d="M 0 0 L 1 1"/><path transform="scale(0)" d="M 0 0 L 2 2"/></svg>');
    assert.equal(result.ok,false);assert.equal(created,singularCount);assert.equal(shots,transformShots+1);
    selection=['selected-spline'];
    const shapeShots=shots,shapeCalls=calls.length;
    result=await methods.importSVGGroup(mixedShapes,.5);
    assert(result.ok,result.error);assert.equal(result.paths,4);assert.equal(result.knots,16);
    assert.equal(shots,shapeShots+1);
    assert(calls.slice(shapeCalls).some(x=>x[0]==='set-property'&&x[1].path==='position'&&x[1].dump.value.x===6&&x[1].dump.value.y===-10));
    selection=['selected-spline'];
    const shapeCount=created;
    result=await methods.importSVGGroup('<svg><rect width="3" height="4"/><circle r="-1"/></svg>');
    assert.equal(result.ok,false);assert.equal(created,shapeCount);assert.equal(shots,shapeShots+1);
    selection=['selected-spline'];
    const viewportShots=shots,viewportCalls=calls.length;
    result=await methods.importSVG('<?xml version="1.0" encoding="UTF-8"?>\n<!-- Export -->'+viewport+'<!-- end -->',1,true);
    assert(result.ok,result.error);assert.equal(shots,viewportShots+1);
    assert(calls.slice(viewportCalls).some(x=>x[0]==='set-property'&&x[1].path==='position'&&x[1].dump.value.x===50&&x[1].dump.value.y===0));
    selection=['selected-spline'];
    const nestedSvgCalls=calls.length;
    result=await methods.importSVGGroup('<svg><title>Example &amp; Road</title><metadata>Design export</metadata><defs><symbol id="road" viewBox="0 0 10 5"><line x2="2" y2="1"/></symbol></defs><use href="#road" x="7.5pt" y="3.75pt" width="15pt" height="7.5pt"><desc>Instance</desc></use><line x2="3"/></svg>',1,true);
    assert(result.ok,result.error);assert.equal(result.paths,2);assert.equal(shots,viewportShots+2);
    assert(calls.slice(nestedSvgCalls).some(x=>x[0]==='set-property'&&x[1].path==='position'&&x[1].dump.value.x===10&&x[1].dump.value.y===-5));
    selection=['selected-spline'];
    const invalidNestedCount=created;
    result=await methods.importSVGGroup('<svg><line x2="1in"/><line x2="1em"/></svg>',1,true);
    assert.equal(result.ok,false);assert.equal(created,invalidNestedCount);assert.equal(shots,viewportShots+2);
    result=await methods.importSVGGroup('<svg><metadata><path d="M 0 0 L 1 1"/></metadata><line x2="1"/></svg>',1,true);
    assert.equal(result.ok,false);assert.equal(created,invalidNestedCount);assert.equal(shots,viewportShots+2);
    result=await methods.importSVGGroup('<svg><symbol id="s" viewBox="0 0 10 10"><line x2="1"/></symbol><use href="#s" width="10"/></svg>',1,true);
    assert.equal(result.ok,false);assert.equal(created,invalidNestedCount);assert.equal(shots,viewportShots+2);
    result=await methods.importSVGGroup('<svg><use href="#missing"/><line x2="1"/></svg>',1,true);
    assert.equal(result.ok,false);assert.equal(created,invalidNestedCount);assert.equal(shots,viewportShots+2);
    result=await methods.importSVGGroup('<svg><svg width="10"><line x2="1"/></svg></svg>',1,true);
    assert.equal(result.ok,false);assert.equal(created,invalidNestedCount);assert.equal(shots,viewportShots+2);
    selection=['selected-spline'];
    const invalidXmlCount=created;
    result=await methods.importSVGGroup('<!DOCTYPE svg [<!ENTITY e SYSTEM "file:///secret">]><svg><line x2="1"/></svg>',1,true);
    assert.equal(result.ok,false);assert.equal(created,invalidXmlCount);assert.equal(shots,viewportShots+2);
    const viewportGroupCalls=calls.length;
    result=await methods.importSVGGroup('\uFEFF<?xml version="1.0"?>\n<!-- Export -->'+nestedViewport+'<!-- end -->',1,true);
    assert(result.ok,result.error);assert.equal(result.paths,2);assert.equal(shots,viewportShots+3);
    assert(calls.slice(viewportGroupCalls).some(x=>x[0]==='set-property'&&x[1].path==='position'&&x[1].dump.value.x===25&&x[1].dump.value.y===-17));
    selection=['selected-spline'];
    const invalidViewportCount=created;
    result=await methods.importSVGGroup('<svg viewBox="0 0 0 1"><line x2="1"/></svg>',1,true);
    assert.equal(result.ok,false);assert.equal(created,invalidViewportCount);assert.equal(shots,viewportShots+3);
    selection=['group-node'];
    const exportCount=created,exportShots=shots,exportCalls=calls.length;
    result=await methods.exportSVGGroup();
    assert(result.ok,result.error);assert.equal(result.svg,eg.svg);assert.equal(result.planeOffset,7);
    assert.equal(created,exportCount);assert.equal(shots,exportShots);
    assert.equal(calls.length,exportCalls+1);
    assert.deepEqual(calls.at(-1)[1].args,[['group-node']]);
    const manifest=require('../package.json').contributions.messages;
    assert.deepEqual(manifest['export-svg-group'].methods,['exportSVGGroup']);
    assert.deepEqual(manifest['save-svg-group'].methods,['saveSVGGroup']);
    assert.deepEqual(manifest['import-svg-group'].methods,['importSVGGroup']);
    assert.deepEqual(manifest['import-svg'].methods,['importSVG']);
    assert.deepEqual(manifest['export-svg'].methods,['exportSVG']);
    const panel=require('../dist/contributions/inspector/Container.js');
    for(const selector of ['spl-svg','spl-svg-scale','spl-svg-viewport','spl-svg-import','spl-svg-import-group','spl-svg-export','spl-svg-export-group'])
      assert(panel.template.includes(selector),'Missing SVG Inspector control '+selector);
    console.log('SVG CONVERTER V2 PASS: cubic/line/relative/closed/scale/roundtrip, Editor import/export, rollback.');
})().catch(error=>{console.error(error);process.exitCode=1;});
