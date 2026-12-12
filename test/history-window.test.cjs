const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const m = {exports:{}};
vm.runInNewContext(fs.readFileSync(require.resolve('../client.js'),'utf8'), {module:m});
const {historyRange, historyWindow, rowAt, rowTop, anchoredTop} = m.exports;

const geometry = {height:22, open:10, detail:321};
const rows = Array.from({length:500}, (_,i) => ({c:{hash:'oid'+i}}));
const positions = items => new Map(items.map((r,i)=>[r.c.hash,i]));

test('100k history renders only viewport, overscan and distinct selection/focus/append targets', () => {
  const range = historyRange(rowTop(50000,geometry)+5, 440, geometry);
  const parts = historyWindow(100000, range, [10, 10, 50010, 75000, 99800, -1, undefined]);
  const indices = Array.from(parts, p=>p.index).filter(i=>i!=null);
  assert.deepEqual(indices, [10, ...Array.from({length:41},(_,i)=>49990+i), 75000, 99800]);
  assert.equal(parts.reduce((px,p)=>px+(p.gap ?? 22),0), 2200000);
});

test('empty, short, scrolled past a shortened history and fractional height windows', () => {
  const range = {start:49990,end:50031,height:24.5};
  assert.equal(historyWindow(0,range,[]).length,0);
  const short = historyWindow(3,range,[0]);
  assert.deepEqual(Array.from(short, p=>p.index ?? p.gap), [0,24.5,2]);
  assert.deepEqual(Array.from(historyWindow(3,historyRange(0,800,geometry),[]),p=>p.index), [0,1,2]);
});

test('a tall detail owns its whole pixel interval, without shifting the following row by one', () => {
  const g = {...geometry, detail:3000};
  assert.equal(rowAt(219,g),9);
  assert.equal(rowAt(220,g),10);
  assert.equal(rowAt(3241,g),10);
  assert.equal(rowAt(3242,g),11);
  const window = historyWindow(500, historyRange(1800,400,g), [10]);
  assert.ok(window.some(p=>p.index===10));
  assert.equal(window.filter(p=>p.index!=null).length,21);
});

test('append, reflow and delayed detail growth retain the top OID and partial row offset', () => {
  const before = {...geometry, rows, top:rowTop(400,geometry)+7};
  assert.equal(anchoredTop(before,positions([...rows,{c:{hash:'next'}}]),geometry),before.top);
  const next = {...geometry,height:25,detail:933,open:11};
  assert.equal(anchoredTop(before,positions([{c:{hash:'new'}},...rows]),next),rowTop(401,next)+7);
  const folded = {...geometry,open:-1,detail:0};
  assert.equal(anchoredTop(before,positions(rows.slice(12)),folded),388*22+7);
  assert.equal(anchoredTop({...before,top:0},positions([{c:{hash:'new'}},...rows]),next),0);
  assert.equal(anchoredTop(before,new Map(),geometry),before.top);
});

test('collapsing a detail while reading it does not skip unrelated commits below it', () => {
  const before = {...geometry, rows, top:rowTop(10,geometry)+222};
  assert.equal(anchoredTop(before,positions(rows),{height:22,open:-1,detail:0}),11*22);
});
