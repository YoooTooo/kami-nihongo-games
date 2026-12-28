export const config = {
  width:960, height:540, minViewWidth:480, tile:48, bodyWidth:32, bodyHeight:54,
  speed:240, jump:620, gravity:1600, step:1/120,
  coyoteTime:0.1, jumpBuffer:0.12
}
export const stage = {
  id:'stage-001', length:3900, required:3, goal:3690, start:110,
  checkpoints:[110,1060,2020,3010],
  // x, top, width, height
  terrain:[
    [0,444,650,120],[650,396,240,170],[990,444,740,120],
    [1500,352,130,30],[1850,444,620,120],[2150,352,150,30],
    [2470,380,270,180],[2860,444,420,120],[3280,352,140,36],
    [3530,424,370,140]
  ],
  decor:[
    ['andon',210,444,82],['kirikabu',780,396,72],['jizou',1320,444,94],
    ['kibako',1560,352,68],['andon',1880,444,82],['jizou',2210,352,90],
    ['kirikabu',2680,380,74],['kibako',2940,444,72],['andon',3560,424,84]
  ],
  blocks:[350,1140,1990,2580,3100].map((x,i)=>({
    x,y:(i===3?380:444)-180,questionId:'n5-00'+(i+1)
  }))
}
