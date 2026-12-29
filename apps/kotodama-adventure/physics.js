// Centralized Game Feel & Physics configuration for Kotodama Adventure.
// All movement, jump, combat impact, camera, and visual juice parameters live here
// so they can be tuned in real time without touching core game logic.

export const PHYSICS_STORAGE_KEY = 'kotodama-adventure:physics-v1'

export const DEFAULT_PHYSICS = {
  // Ground movement
  moveSpeedScale: 1.0,
  groundAccel: 1950,
  groundDecel: 1700,
  turnBrakeDecel: 3600,
  skidThreshold: 145,

  // Air movement
  airAccel: 1200,
  airDecel: 420,
  airTurnDecel: 1550,
  airMaxSpeedScale: 1.05,

  // Jump & gravity
  jumpScale: 1.0,
  gravity: 1580,
  fallGravityMult: 1.38,
  apexGravityMult: 0.72,
  apexVyThreshold: 95,
  jumpCutMult: 0.46,
  maxFallSpeed: 780,
  coyoteTime: 0.11,
  jumpBuffer: 0.13,

  // Combat feel
  hitstopMs: 55,
  enemyKnockbackX: 270,
  enemyKnockbackY: -170,
  attackerRecoilX: 70,
  shakeIntensity: 7,
  shakeDurationMs: 160,

  // Camera
  camSmoothX: 9.5,
  camSmoothY: 7.0,
  camLookaheadX: 68,
  camLookaheadSmooth: 4.5,
  camDeadzoneY: 32,

  // Visual juice
  squashStretch: 1.0,
  dustIntensity: 1.0,
}

export const PHYSICS_PRESETS = {
  balanced: {
    label: 'Balanced (推奨)',
    values: { ...DEFAULT_PHYSICS },
  },
  snappy: {
    label: 'Snappy (超キレ)',
    values: {
      ...DEFAULT_PHYSICS,
      moveSpeedScale: 1.08,
      groundAccel: 2800,
      groundDecel: 2600,
      turnBrakeDecel: 4800,
      airAccel: 1650,
      airTurnDecel: 2200,
      fallGravityMult: 1.52,
      jumpCutMult: 0.40,
      hitstopMs: 48,
      camSmoothX: 12.5,
    },
  },
  weighty: {
    label: 'Weighty (重厚)',
    values: {
      ...DEFAULT_PHYSICS,
      groundAccel: 1350,
      groundDecel: 1050,
      turnBrakeDecel: 2500,
      skidThreshold: 110,
      airAccel: 880,
      airDecel: 240,
      fallGravityMult: 1.45,
      hitstopMs: 75,
      enemyKnockbackX: 340,
      enemyKnockbackY: -210,
      attackerRecoilX: 105,
      shakeIntensity: 10,
      shakeDurationMs: 200,
    },
  },
  classic: {
    label: 'Classic (比較用)',
    values: {
      ...DEFAULT_PHYSICS,
      groundAccel: 6000,
      groundDecel: 6000,
      turnBrakeDecel: 6000,
      airAccel: 6000,
      airDecel: 6000,
      airTurnDecel: 6000,
      gravity: 1600,
      fallGravityMult: 1.0,
      apexGravityMult: 1.0,
      jumpCutMult: 0.55,
      hitstopMs: 0,
      enemyKnockbackX: 0,
      enemyKnockbackY: 0,
      attackerRecoilX: 0,
      shakeIntensity: 0,
      camLookaheadX: 0,
      camDeadzoneY: 0,
      squashStretch: 0,
      dustIntensity: 0,
    },
  },
}

export const PHYSICS_GROUPS = [
  {
    id: 'ground',
    title: '地上移動 (Ground)',
    params: [
      { key: 'moveSpeedScale', label: '移動速度倍率', min: 0.7, max: 1.5, step: 0.05, unit: 'x' },
      { key: 'groundAccel', label: '地上加速度', min: 500, max: 6000, step: 50, unit: 'px/s²' },
      { key: 'groundDecel', label: '地上減速度', min: 400, max: 6000, step: 50, unit: 'px/s²' },
      { key: 'turnBrakeDecel', label: '切り返しブレーキ', min: 800, max: 6500, step: 100, unit: 'px/s²' },
      { key: 'skidThreshold', label: '急停止演出の速度閾値', min: 60, max: 260, step: 5, unit: 'px/s' },
    ],
  },
  {
    id: 'air',
    title: '空中制御 (Air)',
    params: [
      { key: 'airAccel', label: '空中加速度', min: 300, max: 6000, step: 50, unit: 'px/s²' },
      { key: 'airDecel', label: '空中減速度', min: 0, max: 3000, step: 30, unit: 'px/s²' },
      { key: 'airTurnDecel', label: '空中切り返し', min: 300, max: 6000, step: 50, unit: 'px/s²' },
      { key: 'airMaxSpeedScale', label: '空中最高速倍率', min: 0.85, max: 1.25, step: 0.01, unit: 'x' },
    ],
  },
  {
    id: 'jump',
    title: 'ジャンプ・重力 (Jump)',
    params: [
      { key: 'jumpScale', label: 'ジャンプ初速倍率', min: 0.8, max: 1.3, step: 0.02, unit: 'x' },
      { key: 'gravity', label: '基本重力', min: 900, max: 2400, step: 20, unit: 'px/s²' },
      { key: 'fallGravityMult', label: '落下重力倍率', min: 1.0, max: 2.0, step: 0.04, unit: 'x' },
      { key: 'apexGravityMult', label: '頂点滞空倍率', min: 0.4, max: 1.0, step: 0.04, unit: 'x' },
      { key: 'jumpCutMult', label: '短押し高度カット', min: 0.25, max: 0.85, step: 0.02, unit: 'x' },
      { key: 'coyoteTime', label: 'コヨーテタイム', min: 0, max: 0.25, step: 0.01, unit: 's' },
      { key: 'jumpBuffer', label: '先行入力猶予', min: 0, max: 0.25, step: 0.01, unit: 's' },
    ],
  },
  {
    id: 'combat',
    title: '戦闘手応え (Combat)',
    params: [
      { key: 'hitstopMs', label: 'ヒットストップ', min: 0, max: 140, step: 5, unit: 'ms' },
      { key: 'enemyKnockbackX', label: '敵ノックバックX', min: 0, max: 520, step: 10, unit: 'px/s' },
      { key: 'enemyKnockbackY', label: '敵浮き上がりY', min: -360, max: 0, step: 10, unit: 'px/s' },
      { key: 'attackerRecoilX', label: '攻撃時反動', min: 0, max: 220, step: 5, unit: 'px/s' },
      { key: 'shakeIntensity', label: '画面振動の強さ', min: 0, max: 18, step: 0.5, unit: 'px' },
      { key: 'shakeDurationMs', label: '画面振動の時間', min: 0, max: 360, step: 10, unit: 'ms' },
    ],
  },
  {
    id: 'camera',
    title: 'カメラ・演出 (Camera & FX)',
    params: [
      { key: 'camSmoothX', label: 'カメラ追従X', min: 2, max: 20, step: 0.5, unit: '' },
      { key: 'camSmoothY', label: 'カメラ追従Y', min: 2, max: 16, step: 0.5, unit: '' },
      { key: 'camLookaheadX', label: '進行方向先読み', min: 0, max: 160, step: 4, unit: 'px' },
      { key: 'camDeadzoneY', label: '縦デッドゾーン', min: 0, max: 80, step: 2, unit: 'px' },
      { key: 'squashStretch', label: '伸縮演出強度', min: 0, max: 1.6, step: 0.1, unit: 'x' },
      { key: 'dustIntensity', label: '砂埃パーティクル', min: 0, max: 1.6, step: 0.1, unit: 'x' },
    ],
  },
]

export function createPhysicsState(initial = DEFAULT_PHYSICS){
  const state = { ...DEFAULT_PHYSICS }
  try{
    const raw = localStorage.getItem(PHYSICS_STORAGE_KEY)
    if(raw){
      const parsed = JSON.parse(raw)
      if(parsed && typeof parsed === 'object'){
        for(const key of Object.keys(DEFAULT_PHYSICS)){
          const val = parsed[key]
          if(typeof val === 'number' && Number.isFinite(val)) state[key] = val
        }
      }
    }
  }catch{}
  if(initial !== DEFAULT_PHYSICS){
    Object.assign(state, initial)
  }
  return state
}

export function savePhysicsState(state){
  try{
    localStorage.setItem(PHYSICS_STORAGE_KEY, JSON.stringify(state))
  }catch{}
}

export function resetPhysicsState(state, presetId = 'balanced'){
  const src = PHYSICS_PRESETS[presetId]?.values || DEFAULT_PHYSICS
  Object.assign(state, src)
  savePhysicsState(state)
  return state
}
