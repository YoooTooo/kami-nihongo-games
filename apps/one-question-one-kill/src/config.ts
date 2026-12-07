export const GAME_CONFIG={
  maxHp:100,
  roundsToWin:2,
  roundTimeMs:60_000,
  preQuestionMinMs:800,
  preQuestionMaxMs:1_800,
  firstAnswerMs:8_000,
  defenseWindowMs:2_000,
  exactTieMs:0,
  maxShield:4,
  wrongAnswerMultiplier:1.5,
  specialDamage:60,
  counterDamage:30,
  attackRanks:[
    {rank:'S',underMs:1_000,damage:50,label:'神速攻撃'},
    {rank:'A',underMs:2_000,damage:35,label:'強攻撃'},
    {rank:'B',underMs:3_500,damage:25,label:'通常攻撃'},
    {rank:'C',underMs:5_000,damage:15,label:'弱攻撃'},
    {rank:'D',underMs:8_001,damage:10,label:'最低威力攻撃'}
  ],
  defenseRanks:[
    {rank:'DODGE',underMs:200,multiplier:0,label:'完全回避'},
    {rank:'JUST',underMs:500,multiplier:.2,label:'ジャストガード'},
    {rank:'STRONG',underMs:1_000,multiplier:.4,label:'強ガード'},
    {rank:'NORMAL',underMs:2_001,multiplier:.7,label:'通常ガード'}
  ],
  animationMs:{battle:1_000,ko:2_000,questionResult:800,betweenRounds:2_000},
} as const;

export const CPU_CONFIG={accuracy:.8,wrongRate:.12,noAnswerRate:.08,minAnswerMs:900,maxAnswerMs:6_200} as const;
