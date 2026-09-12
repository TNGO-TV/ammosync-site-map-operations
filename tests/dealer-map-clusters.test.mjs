import test from 'node:test';
import assert from 'node:assert/strict';
import { groupPins, groupSummary } from '../lib/dealer-map/clusters.ts';
const pin=(id,x,y,participation='UNJOINED')=>({id,name:id,participation,coordinates:{latitude:y,longitude:x,precision:'ADDRESS'}});
const project=(lat,lng)=>({x:lng,y:lat});
test('nearby pins group deterministically and every mapped dealer appears once',()=>{
 const pins=[pin('c',200,200),pin('b',20,20,'JOINED'),pin('a',0,0)];
 const groups=groupPins(pins,project,null);assert.deepEqual(groups.map(g=>g.locations.map(l=>l.id)),[['a','b'],['c']]);
 assert.deepEqual(groupPins([...pins].reverse(),project,null),groups);assert.equal(groups.flatMap(g=>g.locations).length,pins.length);
 assert.equal(groupSummary(groups[0].locations),'2 dealers · 1 joined · 1 unjoined · 0 paused');
});
test('selected dealers stay individually accessible even at coincident coordinates',()=>{
 const pins=[pin('a',0,0),pin('b',0,0),pin('c',0,0)];
 const groups=groupPins(pins,project,'b');assert.deepEqual(groups.map(g=>g.locations.map(l=>l.id)),[['a','c'],['b']]);
});
test('zooming separates nearby pins; truly coincident dealers remain a selectable group',()=>{
 const pins=[pin('a',0,0),pin('b',20,0),pin('c',20,0)];
 assert.equal(groupPins(pins,project,null).length,1);
 const zoomed=groupPins(pins,(lat,lng)=>({x:lng*4,y:lat*4}),null);assert.deepEqual(zoomed.map(g=>g.locations.map(l=>l.id)),[['a'],['b','c']]);
});
test('unlocated records and invalid projected points never enter map groups',()=>{
 assert.deepEqual(groupPins([{...pin('a',0,0),coordinates:null}],project,null),[]);
 assert.deepEqual(groupPins([pin('a',0,0)],()=>({x:NaN,y:0}),null),[]);
});
