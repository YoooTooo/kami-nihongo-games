import {GAME_CONFIG as C} from './config.js';

export type PlayerId='player'|'cpu';
export type AttackRank='S'|'A'|'B'|'C'|'D';
export type DefenseRank='DODGE'|'JUST'|'STRONG'|'NORMAL'|'FAILED'|'BREAK'|null;
export type Answer={playerId:PlayerId;atMs:number;correct:boolean;choiceId?:string};
export type FighterState={hp:number;shield:number;roundWins:number};
export type MatchState={fighters:Record<PlayerId,FighterState>;round:number;finished:boolean;winner:PlayerId|null};
export type BattleResult={
  attackerId:PlayerId|null;defenderId:PlayerId|null;attackRank:AttackRank|null;defenseRank:DefenseRank;
  attackType:'none'|'normal'|'special';baseDamage:number;damageMultiplier:number;finalDamage:number;counterDamage:number;
  hpBefore:Record<PlayerId,number>;hpAfter:Record<PlayerId,number>;shieldBefore:Record<PlayerId,number>;shieldAfter:Record<PlayerId,number>;
  isSpecialAttack:boolean;isSpecialCounter:boolean;isKnockout:boolean;tie:boolean;
};

const other=(id:PlayerId):PlayerId=>id==='player'?'cpu':'player';
export function attackFor(elapsedMs:number){const item=C.attackRanks.find(x=>elapsedMs<x.underMs)??C.attackRanks.at(-1)!;return{rank:item.rank as AttackRank,damage:item.damage,label:item.label}}
export function defenseFor(deltaMs:number){const item=C.defenseRanks.find(x=>deltaMs<x.underMs);return item?{rank:item.rank as Exclude<DefenseRank,'FAILED'|'BREAK'|null>,multiplier:item.multiplier,label:item.label}:null}

export function resolveBattle(fighters:Record<PlayerId,FighterState>,answers:Partial<Record<PlayerId,Answer>>,questionStartedAt:number):BattleResult{
  const hpBefore={player:fighters.player.hp,cpu:fighters.cpu.hp};
  const shieldBefore={player:fighters.player.shield,cpu:fighters.cpu.shield};
  const correct=Object.values(answers).filter((a):a is Answer=>Boolean(a?.correct)).sort((a,b)=>a.atMs-b.atMs);
  const tie=Boolean(correct[0]&&correct[1]&&correct[0].atMs-correct[1].atMs===C.exactTieMs);
  if(!correct[0]||tie)return emptyResult(hpBefore,shieldBefore,tie);
  const attackerId=correct[0].playerId,defenderId=other(attackerId),defenderAnswer=answers[defenderId];
  const attack=attackFor(Math.max(0,correct[0].atMs-questionStartedAt));
  const isSpecialAttack=shieldBefore[attackerId]===C.maxShield;
  let defenseRank:DefenseRank='FAILED',multiplier=1;
  const timelyDefense=Boolean(defenderAnswer?.correct&&defenderAnswer.atMs-correct[0].atMs<=C.defenseWindowMs);
  if(defenderAnswer&&!defenderAnswer.correct){defenseRank='BREAK';multiplier=C.wrongAnswerMultiplier}
  else if(timelyDefense){const defense=defenseFor(defenderAnswer!.atMs-correct[0].atMs)!;defenseRank=defense.rank;multiplier=defense.multiplier}
  const isSpecialCounter=timelyDefense&&shieldBefore[defenderId]===C.maxShield;
  const baseDamage=isSpecialAttack?C.specialDamage:attack.damage;
  const finalDamage=isSpecialCounter?0:Math.round(baseDamage*multiplier);
  const counterDamage=isSpecialCounter?C.counterDamage:0;
  const hpAfter={...hpBefore};hpAfter[defenderId]=Math.max(0,hpAfter[defenderId]-finalDamage);hpAfter[attackerId]=Math.max(0,hpAfter[attackerId]-counterDamage);
  const shieldAfter={...shieldBefore};
  if(isSpecialAttack)shieldAfter[attackerId]=0;
  if(isSpecialCounter)shieldAfter[defenderId]=0;
  else if(timelyDefense)shieldAfter[defenderId]=Math.min(C.maxShield,shieldAfter[defenderId]+1);
  return{attackerId,defenderId,attackRank:attack.rank,defenseRank,attackType:isSpecialAttack?'special':'normal',baseDamage,damageMultiplier:multiplier,finalDamage,counterDamage,hpBefore,hpAfter,shieldBefore,shieldAfter,isSpecialAttack,isSpecialCounter,isKnockout:hpAfter.player===0||hpAfter.cpu===0,tie:false};
}

function emptyResult(hp:Record<PlayerId,number>,shield:Record<PlayerId,number>,tie:boolean):BattleResult{return{attackerId:null,defenderId:null,attackRank:null,defenseRank:null,attackType:'none',baseDamage:0,damageMultiplier:0,finalDamage:0,counterDamage:0,hpBefore:{...hp},hpAfter:{...hp},shieldBefore:{...shield},shieldAfter:{...shield},isSpecialAttack:false,isSpecialCounter:false,isKnockout:false,tie}}

export class MatchEngine{
  state:MatchState=this.initial();
  initial():MatchState{return{fighters:{player:{hp:C.maxHp,shield:0,roundWins:0},cpu:{hp:C.maxHp,shield:0,roundWins:0}},round:1,finished:false,winner:null}}
  reset(){this.state=this.initial()}
  apply(result:BattleResult){if(this.state.finished)return false;for(const id of ['player','cpu'] as const){this.state.fighters[id].hp=result.hpAfter[id];this.state.fighters[id].shield=result.shieldAfter[id]}
    if(result.isKnockout){const winner=this.state.fighters.player.hp===0?'cpu':'player';this.winRound(winner)}return true}
  timeUp(){const {player,cpu}=this.state.fighters;if(player.hp===cpu.hp)return null;const winner:PlayerId=player.hp>cpu.hp?'player':'cpu';this.winRound(winner);return winner}
  winSuddenDeath(winner:PlayerId){this.winRound(winner)}
  private winRound(winner:PlayerId){this.state.fighters[winner].roundWins++;if(this.state.fighters[winner].roundWins>=C.roundsToWin){this.state.finished=true;this.state.winner=winner;return}this.state.round++;for(const id of ['player','cpu'] as const)this.state.fighters[id].hp=C.maxHp}
}
