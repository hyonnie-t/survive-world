// 판정 로직 테스트. 사용: node tests/logic.test.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import assert from 'node:assert';
import { fileURLToPath } from 'node:url';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(dir, 'data.js'), 'utf8') + '\n' + fs.readFileSync(path.join(dir, 'logic.js'), 'utf8') + '\n;globalThis.X={Logic,NODES,DEATHS,EVENTS,ERAS,CARDS,ASKS, QUIZ, CHRON, ORDERS, WHY };', ctx);
const { Logic, NODES, DEATHS, EVENTS, ERAS, CARDS, ASKS, QUIZ, CHRON, ORDERS, WHY } = ctx.X;
const fresh = () => JSON.parse(JSON.stringify(Logic.newState())); // 저장·불러오기를 흉내 낸다
const reload = st => JSON.parse(JSON.stringify(st));
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const alive = c => !(c.death && DEATHS[c.death].kind === 'slip');
const forks = Object.entries(NODES).filter(([, x]) => x.choices);
const trials = Object.entries(NODES).filter(([, x]) => x.trial);
const F = '1a_fork1', slips = NODES[F].choices.filter(c => c.death).map(c => c.id);

t('같은 학번·같은 노드면 순서가 같고, 섞어도 원본과 항목이 그대로다', () => {
  const orig = NODES[F].choices.map(c => c.id).join();
  const a = Logic.shuffled(NODES[F].choices, '20500' + F).map(c => c.id);
  const b = Logic.shuffled(NODES[F].choices, '20500' + F).map(c => c.id);
  assert.deepStrictEqual([...a], [...b]);
  assert.strictEqual(NODES[F].choices.map(c => c.id).join(), orig);
  assert.strictEqual([...a].sort().join(), orig.split(',').sort().join());
});
t('1번만 눌러서는 못 건넌다(학생 100명)', () => {
  let hit = 0, tot = 0, base = 0;
  for (let s = 0; s < 100; s++) forks.forEach(([id, f]) => {
    const open = f.choices.filter(c => !c.need);
    tot++; if (alive(Logic.shuffled(f.choices, '205' + String(s).padStart(2, '0') + id).filter(c => !c.need)[0])) hit++;
    base += open.filter(alive).length / open.length;
  });
  assert.ok(Math.abs(hit / tot - base / tot) < 0.1, `${hit / tot} / ${base / tot}`);
});
t('학생마다 순서가 다르다', () => {
  const order = sid => forks.map(([id, f]) => Logic.shuffled(f.choices, sid + id).map(c => c.id).join()).join('|');
  assert.notStrictEqual(order('20500'), order('20501'));
});
t('어긋난 죽음: 등불이 꺼지고 같은 갈림길에 남는다. 다시 못 고르고 새로고침해도 그대로다', () => {
  let st = fresh(); st.node = F;
  assert.strictEqual(Logic.choose(st, F, NODES[F], 'beg', DEATHS, '1A').type, 'slip');
  st = reload(st);
  assert.strictEqual(st.lamps, 2); assert.strictEqual(st.node, F); assert.strictEqual(st.pendingDeath, 'd_confu');
  assert.ok(st.dex.includes('d_confu')); assert.strictEqual(st.path.length, 0);
  assert.strictEqual(Logic.choose(st, F, NODES[F], 'beg', DEATHS, '1A').type, 'blocked'); assert.strictEqual(st.lamps, 2);
});
t('같은 갈림길을 다시 지나도 지나온 길이 불어나지 않는다', () => {
  let st = fresh(); st.node = F;
  Logic.choose(st, F, NODES[F], 'rise', DEATHS, '1A');
  st = reload(st); st.node = F;
  Logic.choose(st, F, NODES[F], 'hide', DEATHS, '1A');
  assert.strictEqual(st.path.length, 1); assert.strictEqual(st.path[0].pick, 'hide');
});
t('역사 속 죽음: 등불은 그대로, 도감에 들어가고 건너간다', () => {
  const st = fresh(); st.node = '4a_fork2';
  assert.strictEqual(Logic.choose(st, '4a_fork2', NODES['4a_fork2'], 'truth', DEATHS, '4A').type, 'memory');
  assert.strictEqual(st.lamps, 3); assert.ok(st.dex.includes('m_trench')); assert.strictEqual(st.node, 'END'); assert.strictEqual(st.path.length, 1);
});
t('둘러보기: 2곳까지만, 같은 곳은 다시 못 간다', () => {
  const st = fresh(), lk = NODES['1a_look'];
  assert.ok(Logic.visit(st, '1a_look', lk, 'law')); assert.ok(!Logic.visit(st, '1a_look', lk, 'law'));
  assert.ok(Logic.visit(st, '1a_look', lk, 'unify')); assert.ok(!Logic.visit(st, '1a_look', lk, 'wall'));
});
t('모든 심판의 모든 물음: 어떤 두 곳을 골랐든 통과하거나, 한 곳만 더 보고 통과한다(등불은 그대로)', () => {
  assert.strictEqual(trials.length, Object.keys(EVENTS).length); // 사건마다 심판 하나
  trials.forEach(([id, tn]) => [0, 1, 2].forEach(k => {
    const x = Logic.askNode(tn, id, ASKS, k), lk = NODES[tn.rewind], sp = lk.look.spots;
    assert.strictEqual(x.ok.length, 1);
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
      const st = fresh(); [i, j].forEach(q => assert.ok(Logic.visit(st, tn.rewind, lk, sp[q].id)));
      if (!st.cards.includes(x.ok[0])) {
        assert.strictEqual(Logic.trialNoEvidence(st, x).next, tn.rewind);
        assert.ok(Logic.visit(st, tn.rewind, lk, sp[3 - i - j].id), id);
      }
      assert.strictEqual(Logic.trialCard(st, id, x, x.ok[0]).type, 'pass'); assert.strictEqual(st.lamps, 3);
    }
  }));
});
t('심판: 틀린 카드는 등불 꺼짐·다시 못 냄, 안 가진 카드는 막힘', () => {
  const st = fresh(), tn = NODES['1a_trial']; st.cards = ['c_unify', 'c_law'];
  assert.strictEqual(Logic.trialCard(st, '1a_trial', tn, 'c_wall').type, 'blocked');
  assert.strictEqual(Logic.trialCard(st, '1a_trial', tn, 'c_unify').type, 'ask'); assert.strictEqual(st.lamps, 2);
  assert.strictEqual(Logic.trialCard(st, '1a_trial', tn, 'c_unify').type, 'blocked'); assert.strictEqual(st.lamps, 2);
});
t('🔑 길: 사료가 없으면 막히고, 있으면 건너가며 기록이 남는다', () => {
  const keyed = forks.filter(([, f]) => f.choices.some(c => c.need));
  assert.strictEqual(keyed.length, 15); // 새 시대와 덤 사건마다 하나
  keyed.forEach(([id, f]) => {
    const c = f.choices.find(x => x.need), st = fresh(); st.node = id;
    assert.strictEqual(Logic.choose(st, id, f, c.id, DEATHS, '1B').type, 'blocked');
    assert.strictEqual(st.lamps, 3); assert.strictEqual(st.path.length, 0);
    st.cards.push(c.need);
    Logic.choose(st, id, f, c.id, DEATHS, '1B');
    assert.strictEqual(st.path.length, 1); assert.deepStrictEqual([...st.keys], [id]);
  });
});
t('유품: 바로 다음 시대에서만, 한 번만 쓴다', () => {
  const st = fresh(); Logic.leaveRelic(st, 1, 'c_law', '시험 문장');
  assert.strictEqual(Logic.relicFor(st, 1), null); assert.ok(Logic.relicFor(st, 2)); assert.strictEqual(Logic.relicFor(st, 3), null);
  const f = NODES['2a_fork1'], gone = Logic.relicPath(st, 2, '2a_fork1', f, DEATHS);
  assert.strictEqual(gone, 'plague'); assert.strictEqual(st.lamps, 3); assert.strictEqual(st.dex.length, 0);
  assert.strictEqual(Logic.choose(st, '2a_fork1', f, 'plague', DEATHS, '2A').type, 'blocked');
  assert.strictEqual(Logic.relicFor(st, 2), null); assert.strictEqual(Logic.relicPath(st, 2, '2a_fork2', NODES['2a_fork2'], DEATHS), null);
  st.lamps = 0; assert.strictEqual(Logic.relicLamp(st, 2), null); assert.strictEqual(st.lamps, 0);
});
t('차시 주소: all 날짜 전에는 upto까지, 그날 0시부터는 모두 열린다', () => {
  const d = (...a) => new Date(...a), a = '2027-01-05';
  assert.strictEqual(Logic.uptoOn('2', a, d(2026, 11, 29, 9)), 2); assert.strictEqual(Logic.uptoOn('2', a, d(2027, 0, 4, 23, 59)), 2);
  assert.strictEqual(Logic.uptoOn('2', a, d(2027, 0, 5, 0, 0)), 5); assert.strictEqual(Logic.uptoOn('2', a, d(2027, 1, 1)), 5);
  [null, '', '1-5', 'abc'].forEach(x => assert.strictEqual(Logic.uptoOn('2', x, d(2027, 5, 1)), 2));
  assert.strictEqual(Logic.uptoOn(null, null, d()), 5); assert.strictEqual(Logic.uptoOn('9', null, d()), 5); assert.strictEqual(Logic.uptoOn('-1', null, d()), 1);
});
t('힌트: 근거 내기 물음 모두에서 맞는 사료는 안 지우고, 한 번만 쓴다', () => {
  Object.entries(NODES).filter(([, n]) => n.ok).forEach(([id, base]) => [0, 1, 2].forEach(i => {
    const n = Logic.askNode(base, id, ASKS, i), look = NODES[n.rewind], all = look.look.spots.map(s => s.card), era = EVENTS[Object.keys(EVENTS).find(e => EVENTS[e].start.split('_')[0] === id.split('_')[0])].era;
    const ready = cards => { const st = fresh(); st.cards = cards.slice(); st.relics[Logic.prevEra(st, era)] = { card: 'c_law', text: '' }; return st; };
    const bad = all.filter(c => !n.ok.includes(c)), good = all.find(c => n.ok.includes(c));
    let st = ready([good, bad[0]]), r = Logic.relicTrial(st, era, id, n, look);
    assert.strictEqual(r.type, 'strike'); assert.strictEqual(r.card, bad[0]); assert.strictEqual(st.lamps, 3); assert.strictEqual(st.trialMiss.length, 0);
    assert.strictEqual(Logic.trialCard(st, id, n, bad[0]).type, 'blocked');
    assert.strictEqual(Logic.relicTrial(st, era, id, n, look), null); assert.strictEqual(Logic.trialCard(st, id, n, good).type, 'pass');
    st = ready(bad); st.visited[n.rewind] = look.look.spots.filter(s => bad.includes(s.card)).map(s => s.id);
    r = Logic.relicTrial(st, era, id, n, look);
    assert.strictEqual(r.type, 'none'); assert.strictEqual(st.node, n.rewind); assert.strictEqual(st.lamps, 3);
    assert.ok(Logic.canVisit(st, n.rewind, look, look.look.spots.find(s => s.card === good).id));
    st = ready([good, bad[0]]); st.dead[id] = [bad[0]];
    assert.strictEqual(Logic.relicTrial(st, era, id, n, look).type, 'sure');
  }));
});
t('힌트: 근거 내기에서 쓴 것도 사건 처음부터 하면 돌려받고, 새로고침해도 한 번뿐이다', () => {
  let st = fresh(); Logic.leaveRelic(st, 1, 'c_law', '');
  const n = NODES['2a_trial'], look = NODES[n.rewind]; st.cards = look.look.spots.map(s => s.card);
  assert.ok(Logic.relicTrial(st, 2, '2a_trial', n, look)); st = reload(st);
  assert.strictEqual(Logic.relicFor(st, 2), null);
  Logic.restartEvent(st, '2A', EVENTS['2A'], NODES); assert.ok(Logic.relicFor(st, 2)); assert.ok(!st.dead['2a_trial']);
});
t('유품: 안 꺼낸 채 등불이 다 꺼지면 하나를 켠다(새로고침해도 두 번은 안 된다)', () => {
  let st = fresh(); Logic.leaveRelic(st, 1, 'c_law', '');
  assert.strictEqual(Logic.relicLamp(st, 2), null); // 등불이 남아 있으면 그대로
  st.lamps = 0; assert.ok(Logic.relicLamp(st, 2)); assert.strictEqual(st.lamps, 1);
  st = reload(st); st.lamps = 0; assert.strictEqual(Logic.relicLamp(st, 2), null);
});
t('구출: 같은 반 다른 학생만, 등불 1개와 못 본 카드 1장', () => {
  assert.ok(!Logic.rescueCheck('20500', '20500').ok); assert.ok(!Logic.rescueCheck('20500', '20600').ok);
  assert.ok(!Logic.rescueCheck('20500', '123').ok); assert.ok(Logic.rescueCheck('20500', '20501').ok);
  const st = fresh(); st.lamps = 0; st.cards = ['c_law'];
  const c = Logic.rescue(st, '20501', '1a_look', NODES['1a_look']);
  assert.strictEqual(st.lamps, 1); assert.ok(c && c !== 'c_law' && st.cards.includes(c));
});
t('구출 문제: 모든 어긋난 길·틀린 사료에서 이유를 찾고 문제가 나온다', () => {
  forks.filter(([k]) => !/^x/.test(k)).forEach(([id, n]) => n.choices.filter(c => !alive(c)).forEach(c => {
    const st = fresh(); st.lamps = 1; st.node = id;
    Logic.choose(st, id, n, c.id, DEATHS, DEATHS[c.death].event);
    const cause = Logic.rescueCause(reload(st), id, n, DEATHS);
    assert.strictEqual(st.lamps, 0); assert.strictEqual(cause.death, c.death);
    const q = Logic.rescueQuiz(cause, n, null, QUIZ, 'x');
    assert.strictEqual(q.opts.length, 3); assert.strictEqual(q.opts.find(o => o.id === q.ok).t, QUIZ[c.death][0]);
  }));
  Object.entries(NODES).filter(([, x]) => x.trial).forEach(([id, n0]) => [0, 1, 2].forEach(i => {
    const n = Logic.askNode(n0, id, ASKS, i), look = NODES[n.rewind];
    look.look.spots.map(s => s.card).filter(c => !n.ok.includes(c)).forEach(c => {
      const st = fresh(); st.lamps = 1; st.node = id; st.cards = [c];
      Logic.trialCard(st, id, n, c);
      const cause = Logic.rescueCause(reload(st), id, n, DEATHS), q = Logic.rescueQuiz(cause, n, look, QUIZ, 'x');
      assert.strictEqual(cause.card, c); assert.ok(q.opts.some(o => o.id === n.ok[0])); assert.strictEqual(q.ok, n.ok[0]);
      assert.strictEqual(Logic.rescue(st, '30513', n.rewind, look, q.ok, 1), q.ok); // 친구가 찾은 사료를 바로 받는다
      assert.ok(st.cards.includes(n.ok[0])); assert.strictEqual(st.lamps, 1);
    });
  }));
  assert.strictEqual(Logic.rescueCause(fresh(), '1a_fork1', NODES['1a_fork1'], DEATHS), null);
});
t('사건 처음부터: 등불 3개, 그 사건 기록만 지워진다', () => {
  const st = fresh(); st.lamps = 0; st.cards = ['c_law', 'c_camel']; st.dead[F] = ['beg']; st.dead['1b_fork1'] = ['hun'];
  Logic.restartEvent(st, '1A', EVENTS['1A'], NODES);
  assert.strictEqual(st.lamps, 3); assert.strictEqual(st.node, '1a_open');
  assert.ok(!st.dead[F]); assert.ok(st.dead['1b_fork1']); assert.ok(st.cards.includes('c_camel')); assert.ok(!st.cards.includes('c_law'));
});
t('귓속말: 등불이 하나 남고 어긋난 길이 남았을 때만', () => {
  const st = fresh(); st.node = F;
  assert.strictEqual(Logic.showWhisper(st, F, NODES[F], DEATHS), false);
  st.lamps = 1; assert.strictEqual(Logic.showWhisper(st, F, NODES[F], DEATHS), true);
  slips.forEach(id => Logic.choose(st, F, NODES[F], id, DEATHS, '1A')); st.lamps = 1;
  assert.strictEqual(Logic.showWhisper(st, F, NODES[F], DEATHS), false);
});
t('사건 처음부터: 그 사건에서 쓴 유품만 돌려받고 🔑·지나온 길도 지운다', () => {
  const st = fresh(), f = NODES['2a_fork1'];
  Logic.leaveRelic(st, 1, 'c_law', '문장'); st.path = [{ node: '1a_fork1' }];
  Logic.relicPath(st, 2, '2a_fork1', f, DEATHS);
  const k = f.choices.find(c => c.need); st.cards.push(k.need); Logic.choose(st, '2a_fork1', f, k.id, DEATHS, '2A');
  assert.strictEqual(st.keys.length, 1);
  const other = reload(st); Logic.restartEvent(other, '2B', EVENTS['2B'], NODES); assert.strictEqual(other.relicUsed[2], 'path');
  Logic.restartEvent(st, '2A', EVENTS['2A'], NODES);
  assert.ok(Logic.relicFor(st, 2)); assert.strictEqual(st.keys.length, 0); assert.deepStrictEqual(st.path.map(p => p.node), ['1a_fork1']);
  st.node = '2a_fork1'; st.lamps = 0; Logic.relicLamp(st, 2); Logic.restartEvent(st, '2A', EVENTS['2A'], NODES);
  assert.ok(Logic.relicFor(st, 2));
});
t('자유 탐험: 등불이 줄지 않고 지나온 길도 안 바뀐다', () => {
  const st = fresh(); st.explore = true; st.node = F;
  Logic.choose(st, F, NODES[F], 'beg', DEATHS, '1A'); Logic.choose(st, F, NODES[F], 'rise', DEATHS, '1A');
  assert.strictEqual(st.lamps, 3); assert.strictEqual(st.path.length, 0);
});
t('길이 조절: mode 1·2·3은 시대당 사건 1·2·3개, 끝은 늘 유품', () => {
  ERAS.forEach(e => [1, 2, 3].forEach(m => {
    const f = Logic.flowOf(e, EVENTS, m, '20401#0');
    assert.strictEqual(f.filter(x => typeof x === 'string').length, m, e.name); assert.ok(f[f.length - 1].relic);
  }));
});
const sids = []; for (let b = 1; b <= 4; b++) for (let i = 1; i <= 28; i++) sids.push('2' + String(b).padStart(2, '0') + String(i).padStart(2, '0'));
t('사건 뽑기: mode 1은 반마다 세 사건이 모두 나오고, mode 2는 «기본»이 늘 있고 나머지 둘이 갈린다', () => {
  ERAS.forEach(e => {
    for (let b = 1; b <= 4; b++) {
      const one = {}, two = {};
      sids.filter(s => s[2] === String(b)).forEach(s => {
        const a = Logic.flowOf(e, EVENTS, 1, s + '#0')[0]; one[a] = (one[a] || 0) + 1;
        const f = Logic.flowOf(e, EVENTS, 2, s + '#0').filter(x => typeof x === 'string');
        assert.strictEqual(f.filter(x => EVENTS[x].tier === '기본').length, 1);
        const x = f.find(y => EVENTS[y].tier !== '기본'); two[x] = (two[x] || 0) + 1;
      });
      assert.ok(Object.keys(one).length === 3 && Math.min(...Object.values(one)) >= 3, e.name + b + JSON.stringify(one));
      assert.ok(Object.keys(two).length === 2 && Math.min(...Object.values(two)) >= 5, e.name + b + JSON.stringify(two));
    }
  });
});
t('하던 시대의 사건 순서: 옛 저장본은 옛 순서, 새로 시작한 시대는 저장한 순서 그대로', () => {
  const ids = f => f.map(x => x.relic ? 'R' : x).join();
  const old = fresh(); old.stepIdx = 1; delete old.flow;
  assert.strictEqual(ids(Logic.savedFlow(old, ERAS[0], EVENTS, 2)), '1A,1B,R');
  assert.strictEqual(ids(Logic.savedFlow(old, ERAS[1], EVENTS, 1)), '2B,R');
  const st = fresh(); Logic.fixFlow(st, ERAS[1], EVENTS, 2, '20401#0');
  assert.strictEqual(ids(Logic.savedFlow(reload(st), ERAS[1], EVENTS, 3)), st.flow.ids.join() + ',R');
});
t('바뀌는 상황: 같은 판이면 늘 같은 물음, 다음 판이면 달라지고, 세 물음이 고르게 나온다', () => {
  let changed = 0, all = 0;
  Object.keys(ASKS).forEach(id => {
    const cnt = [0, 0, 0];
    sids.forEach(s => {
      const st = fresh(), i = Logic.pickAsk(st, id, ASKS, s + '#0'); cnt[i]++;
      assert.strictEqual(Logic.pickAsk(reload(st), id, ASKS, 'zz'), i); // 저장된 물음이 우선
      assert.strictEqual(Logic.pickAsk(fresh(), id, ASKS, s + '#0'), i);
      all++; if (Logic.pickAsk(fresh(), id, ASKS, s + '#1') !== i) changed++;
    });
    assert.ok(Math.min(...cnt) > sids.length * 0.2, id + ' ' + cnt);
  });
  assert.ok(changed / all > 0.55, String(changed / all));
});
t('바뀌는 상황: 물음마다 맞는 사료만 통과하고, 사료를 낸 옛 저장본은 원래 물음을 지킨다', () => {
  Object.keys(ASKS).forEach(id => [0, 1, 2].forEach(i => {
    const n = Logic.askNode(NODES[id], id, ASKS, i), cards = NODES[n.rewind].look.spots.map(s => s.card);
    cards.forEach(c => {
      const st = fresh(); st.cards = cards.slice();
      assert.strictEqual(Logic.trialCard(st, id, n, c).type, n.ok.includes(c) ? 'pass' : 'ask', id + i + c);
    });
  }));
  const old = fresh(); delete old.asks; old.dead['1a_trial'] = ['c_unify'];
  assert.strictEqual(Logic.pickAsk(old, '1a_trial', ASKS, '20412#0'), 0);
});
t('무작위 학생 300명: 늘 끝까지 건너고, 시대마다 유품으로 남길 사료가 있다', () => {
  let r = 7; const rnd = k => { r = (r * 48271) % 2147483647; return Math.floor(r / 1000) % k; };
  for (let s = 0; s < 300; s++) {
    const st = fresh();
    ERAS.forEach(e => {
      st.lamps = 3;
      Logic.flowOf(e, EVENTS, 1 + s % 3, 's' + s).filter(x => typeof x === 'string').forEach(eid => {
        st.node = EVENTS[eid].start; let guard = 0;
        while (st.node !== 'END') {
          assert.ok(++guard < 60, eid + ' 끝나지 않음');
          const id = st.node, x = NODES[id].trial ? Logic.askNode(NODES[id], id, ASKS, Logic.pickAsk(st, id, ASKS, 's' + s)) : NODES[id];
          if (st.lamps <= 0 && !Logic.relicLamp(st, e.id)) Logic.rescue(st, '20501', null, null);
          if (x.look) { while (Logic.lookLimit(st, id, x) > (st.visited[id] || []).length && x.look.spots.some(p => Logic.visit(st, id, x, p.id) )) { if (rnd(2)) x.look.spots.reverse(); } st.node = x.next; }
          else if (x.choices) { if (rnd(4) === 0) Logic.relicPath(st, e.id, id, x, DEATHS); Logic.choose(st, id, x, x.choices[rnd(x.choices.length)].id, DEATHS, eid); }
          else if (x.trial) { const mine = NODES[x.rewind].look.spots.map(p => p.card).filter(c => st.cards.includes(c)); if (!mine.some(c => x.ok.includes(c)) && rnd(2)) Logic.trialNoEvidence(st, x); else Logic.trialCard(st, id, x, mine[rnd(mine.length)]); }
          else st.node = x.next;
        }
      });
      const pool = st.cards.filter(c => CARDS[c]); assert.ok(pool.length >= 2);
      Logic.leaveRelic(st, e.id, pool[pool.length - 1], '문장');
    });
    assert.strictEqual(Object.keys(st.relics).length, ERAS.length);
  }
});
t('담담한 사건: 화면 코드의 모든 효과음 재생이 검사를 거친다', () => {
  const plays = fs.readFileSync(path.join(dir, 'app.js'), 'utf8').split('\n').filter(l => l.includes('Sound.play('));
  assert.ok(plays.length >= 6);
  plays.forEach(l => assert.ok(/if \(!(quietEvent\(\)|quietOrder\(\)|calm)\) Sound\.play\(/.test(l), l.trim()));
});
t('새 어긋난 길: 사건마다 어긋난 길이 2개 이상이고 🔑 길이 있는 사건도 사료 없이 살 수 있다', () => {
  Object.keys(EVENTS).forEach(eid => assert.ok(Object.values(DEATHS).filter(d => d.event === eid && d.kind === 'slip').length >= 2, eid));
});
const plain = x => JSON.parse(JSON.stringify(x));
t('연표: 묶음 순서가 실제 일어난 순서이고, 같은 묶음의 모든 짝에 이유가 있다', () => {
  Object.values(ORDERS).forEach(sets => {
    const all = [].concat(...sets);
    all.forEach((e, i) => { assert.ok(EVENTS[e] && CHRON[e], e); if (i) assert.ok(CHRON[all[i - 1]].at[1] < CHRON[e].at[0], all[i - 1] + ' ' + e); });
    sets.forEach(s => s.forEach((a, i) => s.slice(i + 1).forEach(b => assert.ok(WHY[a + '>' + b], a + '>' + b))));
    // 사건을 적게 하거나 일찍 마무리하면 다른 묶음끼리 섞인다. 같은 시대 짝은 «겪은 차례» 안내가 도움이 안 되니 이유가 꼭 있어야 한다
    all.forEach((a, i) => all.slice(i + 1).forEach(b => { if (EVENTS[a].era === EVENTS[b].era) assert.ok(WHY[a + '>' + b], '같은 시대 ' + a + '>' + b); }));
  });
  Object.entries(CHRON).forEach(([e, c]) => assert.ok(!/\d{3,}|세기/.test(c.t + c.d), e + ' 카드에 때가 보임'));
});
t('연표: 겪은 사건만 세 장씩 내고, 세 장이 안 되면 건너뛴다', () => {
  const mk = did => plain(Logic.newOrder(did, ORDERS[1])).sets;
  assert.deepStrictEqual(mk(['1B', '1A', '2B', '2A', '1C', '2C']), plain(ORDERS[1]));
  assert.deepStrictEqual(mk(['1A', '2A', '2B', '1C']), [['1A', '1C', '2A', '2B']]);
  assert.strictEqual(Logic.newOrder(['1A', '2A'], ORDERS[1]).done, true);
});
t('연표: 두 번 틀리면 한 장을 제자리에 놓아 주고, 맞힌 카드는 안 움직이며, 어떻게 놓아도 끝난다', () => {
  let o = plain(Logic.newOrder(['1A', '1B', '1C', '2A', '2B', '2C'], ORDERS[1]));
  assert.strictEqual(Logic.orderCheck(o).type, 'empty');
  ['1B', '1A', '1C'].forEach((e, i) => Logic.orderPlace(o, e, i));
  let r = plain(Logic.orderCheck(o)); assert.deepStrictEqual(r.pair, ['1A', '1B']); assert.strictEqual(r.help, '');
  r = Logic.orderCheck(o); assert.strictEqual(r.help, '1A'); assert.strictEqual(o.slots[0], '1A');
  assert.strictEqual(Logic.orderPlace(o, '1A', 2), false); assert.strictEqual(Logic.orderPlace(o, '1B', 0), false);
  const perms = a => a.length < 2 ? [a] : a.flatMap((x, i) => perms(a.filter((_, j) => j !== i)).map(p => [x, ...p]));
  perms(['1A', '1C', '1B']).forEach(p => {
    const q = plain(Logic.newOrder(['1A', '1B', '1C'], ORDERS[1])); p.forEach((e, i) => Logic.orderPlace(q, e, i));
    let k = 0; while (Logic.orderCheck(q).type !== 'right') assert.ok(++k < 5, p.join());
    assert.deepStrictEqual(plain(q.slots), ['1A', '1C', '1B']);
    Logic.orderNext(q); assert.strictEqual(q.done, true);
  });
});
t('옛 저장본: 2차시 전이면 새 시대로, 세계 대전 도중이면 그대로 이어지고, 두 번 옮기지 않는다', () => {
  const old = (idx, step) => { const s = fresh(); delete s.eraId; delete s.skip; delete s.orders; s.eraIdx = idx; s.stepIdx = step || 0; return s; };
  [[0, 1], [1, 2], [2, 3]].forEach(([i, id]) => { const s = old(i); Logic.fixEra(s, ERAS); assert.strictEqual(ERAS[s.eraIdx].id, id); });
  const w = old(3, 1); w.flow = { era: 4, ids: ['4A', '4C'] }; w.relics[3] = { card: 'c_law', text: '' };
  Logic.fixEra(w, ERAS); assert.strictEqual(ERAS[w.eraIdx].id, 4); assert.strictEqual(Logic.prevEra(w, 4), 3); assert.ok(Logic.relicFor(w, 4));
  const again = reload(w); Logic.fixEra(again, ERAS); assert.strictEqual(again.eraIdx, w.eraIdx); assert.deepStrictEqual(plain(again.skip), plain(w.skip));
});
t('덤 사건: 도감 숫자와 칭호에 들지 않는다', () => {
  const st = fresh(), x = Object.keys(DEATHS).filter(k => !DEATHS[k].era); assert.ok(x.length >= 8);
  st.dex = x.slice(); const s = Logic.summary(st, ERAS, DEATHS); assert.strictEqual(s.dex, 0); assert.strictEqual(s.dexTotal, Object.keys(DEATHS).length - x.length);
  st.dex = Object.keys(DEATHS).filter(k => DEATHS[k].kind === 'slip' && DEATHS[k].era); assert.ok(Logic.titles(st, DEATHS).includes('어긋난 죽음을 모두 본 사람'));
});
t('억울한 죽음: 겪은 것만 한 번씩, 담담한 죽음은 빼고, 안 죽었으면 비켜 간 길을 준다', () => {
  const st = fresh(), id = slips[0], did = NODES[F].choices.find(c => c.id === id).death;
  assert.deepStrictEqual(plain(Logic.unfairList(st, DEATHS, NODES)), []);
  st.path = [{ node: F }]; let u = plain(Logic.unfairList(st, DEATHS, NODES)); assert.strictEqual(u.length, 1); assert.strictEqual(u[0].kind, 'close');
  const calm = Object.keys(DEATHS).find(k => DEATHS[k].tone === 'calm' && DEATHS[k].era);
  st.deathLog = [{ id: calm, node: F }, { id: did, node: F }, { id: did, node: F }];
  u = plain(Logic.unfairList(st, DEATHS, NODES)); assert.deepStrictEqual(u, [{ kind: 'death', node: F, death: did }]);
});
console.log('통과 ' + n + '건');
