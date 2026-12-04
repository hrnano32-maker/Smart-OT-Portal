const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const main = fs.readFileSync('index.html','utf8');
const sign = fs.readFileSync('sign.html','utf8');
function inlineScripts(html) {
  return [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]);
}
test('inline JavaScript parses', () => {
  for(const html of [main,sign]) {
    const scripts=inlineScripts(html);
    assert.ok(scripts.length);
    for(const script of scripts) new vm.Script(script);
  }
});
function extract(source,start,next) {
  const i=source.indexOf(start), j=source.indexOf(next,i+start.length);
  assert.ok(i>=0 && j>i, start);
  return source.slice(i,j);
}
const ctx = vm.createContext({});
vm.runInContext(
  extract(main,'const THAI_MONTHS =','const THAI_MONTHS_FULL =') +
  extract(main,'function todayBangkok()','function formatThaiDate('),ctx);
test('payroll period boundary and year rollover',()=>{
  const f=(date,mode)=>ctx.getPayrollPeriod(date,mode).key;
  assert.equal(f('2026-12-10','biweekly'),'BW-2026-12-1');
  assert.equal(f('2026-12-11','biweekly'),'BW-2026-12-2');
  assert.equal(f('2026-12-25','biweekly'),'BW-2026-12-2');
  assert.equal(f('2026-12-26','biweekly'),'BW-2027-01-1');
  assert.equal(f('2027-01-01','monthly26'),'M26-2027-01');
  assert.equal(f('2026-12-26','monthly26'),'M26-2027-01');
  assert.equal(f('2026-12-31','monthly1'),'M1-2026-12');
});
test('time calculation and invalid inputs',()=>{
  assert.equal(ctx.calcHours('17:15','20:15'),3);
  assert.equal(ctx.calcHours('17:15','22:15'),5);
  assert.equal(ctx.calcHours('22:00','01:00'),3);
  assert.equal(ctx.calcHours('99:00','20:15'),0);
  assert.equal(ctx.calcHours('17:15','17:15'),0);
  assert.equal(ctx.calcHours('','20:15'),0);
});
test('no embedded HR PIN or employee fallback; no local-only submit success',()=>{
  assert.ok(!main.includes('DEFAULT_HR_PIN'));
  assert.ok(main.includes('const INITIAL_EMPLOYEES = [];'));
  assert.ok(sign.includes('const FALLBACK_EMPLOYEES = [];'));
  assert.ok(!main.includes('return { ok: true, localOnly: true }'));
  assert.ok(main.includes('res.verified === true'));
  assert.ok(!main.includes('data-bard-client-injected="true"'));
  assert.ok(!sign.includes('fetch(GAS_URL'));
  assert.ok(!fs.existsSync('.github/workflows/index.html'));
});
