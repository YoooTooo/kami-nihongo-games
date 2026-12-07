import {describe,expect,it} from 'vitest';
import {GAME_CONFIG as C} from './config.js';
import {attackFor,defenseFor,MatchEngine,resolveBattle,type FighterState} from './engine.js';
const fighters=(p:Partial<FighterState>={},c:Partial<FighterState>={})=>({player:{hp:100,shield:0,roundWins:0,...p},cpu:{hp:100,shield:0,roundWins:0,...c}});
const correct=(playerId:'player'|'cpu',atMs:number)=>({playerId,atMs,correct:true});
const wrong=(playerId:'player'|'cpu',atMs:number)=>({playerId,atMs,correct:false});

describe('battle rank boundaries',()=>{
  it.each([[999,'S',50],[1000,'A',35],[1999,'A',35],[2000,'B',25],[3499,'B',25],[3500,'C',15],[4999,'C',15],[5000,'D',10],[8000,'D',10]] as const)('%dms => %s',(ms,rank,damage)=>expect(attackFor(ms)).toMatchObject({rank,damage}));
  it.each([[199,'DODGE',0],[200,'JUST',.2],[499,'JUST',.2],[500,'STRONG',.4],[999,'STRONG',.4],[1000,'NORMAL',.7],[2000,'NORMAL',.7]] as const)('%dms defense',(ms,rank,multiplier)=>expect(defenseFor(ms)).toMatchObject({rank,multiplier}));
});
describe('battle resolution',()=>{
  it('applies a normal first-correct attack',()=>{const r=resolveBattle(fighters(),{player:correct('player',2500)},0);expect(r).toMatchObject({attackerId:'player',attackRank:'B',finalDamage:25});expect(r.hpAfter.cpu).toBe(75)});
  it('applies every defense multiplier',()=>{for(const [delta,damage] of [[100,0],[300,5],[700,10],[1500,18]] as const){const r=resolveBattle(fighters(),{player:correct('player',2000),cpu:correct('cpu',2000+delta)},0);expect(r.finalDamage).toBe(damage)}});
  it('uses 1.5x damage after a wrong answer',()=>{const r=resolveBattle(fighters(),{player:correct('player',1500),cpu:wrong('cpu',900)},0);expect(r.defenseRank).toBe('BREAK');expect(r.finalDamage).toBe(53)});
  it('does nothing when both are wrong or absent',()=>{expect(resolveBattle(fighters(),{player:wrong('player',100)},0).attackType).toBe('none');expect(resolveBattle(fighters(),{},0).finalDamage).toBe(0)});
  it('treats exactly simultaneous correct answers as a draw',()=>{const r=resolveBattle(fighters(),{player:correct('player',1000),cpu:correct('cpu',1000)},0);expect(r.tie).toBe(true);expect(r.hpAfter).toEqual({player:100,cpu:100})});
  it('gains one shield even when guarded damage causes KO',()=>{const r=resolveBattle(fighters({}, {hp:5,shield:2}),{player:correct('player',1500),cpu:correct('cpu',3000)},0);expect(r.hpAfter.cpu).toBe(0);expect(r.shieldAfter.cpu).toBe(3)});
  it('fires and consumes a special only if shield was already full',()=>{const r=resolveBattle(fighters({shield:C.maxShield}),{player:correct('player',1200)},0);expect(r).toMatchObject({isSpecialAttack:true,baseDamage:60,finalDamage:60});expect(r.shieldAfter.player).toBe(0)});
  it('counters a special, consumes both stacks, and cannot be countered again',()=>{const r=resolveBattle(fighters({shield:4},{shield:4}),{player:correct('player',1000),cpu:correct('cpu',1500)},0);expect(r).toMatchObject({isSpecialAttack:true,isSpecialCounter:true,finalDamage:0,counterDamage:30});expect(r.hpAfter).toEqual({player:70,cpu:100});expect(r.shieldAfter).toEqual({player:0,cpu:0})});
  it('never lowers HP below zero',()=>expect(resolveBattle(fighters({}, {hp:1}),{player:correct('player',500),cpu:wrong('cpu',600)},0).hpAfter.cpu).toBe(0));
});
describe('match flow',()=>{
  it('resets HP but carries shields between rounds and ends at two wins',()=>{const e=new MatchEngine();const ko=resolveBattle(fighters({shield:2},{hp:10,shield:3}),{player:correct('player',500)},0);e.apply(ko);expect(e.state).toMatchObject({round:2,finished:false});expect(e.state.fighters.player).toMatchObject({hp:100,shield:2,roundWins:1});e.apply({...ko,hpBefore:{player:100,cpu:100},hpAfter:{player:100,cpu:0}});expect(e.state).toMatchObject({finished:true,winner:'player'})});
  it('uses remaining HP at time-up and allows a tied sudden death',()=>{const e=new MatchEngine();e.state.fighters.player.hp=80;e.state.fighters.cpu.hp=70;expect(e.timeUp()).toBe('player');const tied=new MatchEngine();expect(tied.timeUp()).toBeNull();tied.winSuddenDeath('cpu');expect(tied.state.fighters.cpu.roundWins).toBe(1)});
  it('does not apply a result twice after match end',()=>{const e=new MatchEngine();e.state.fighters.player.roundWins=1;e.apply({...resolveBattle(fighters({}, {hp:1}),{player:correct('player',100)},0),isKnockout:true});expect(e.apply(resolveBattle(fighters(),{cpu:correct('cpu',100)},0))).toBe(false)});
});
