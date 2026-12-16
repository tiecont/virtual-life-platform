// Texture-space cut lines and bind joints for the approved 512 px body layers.
// Each contour references the original UVs. No generated pixels or changes to
// the source atlas. Narrow overlaps under the armour keep pivots covered.
type XY = readonly [number, number]
export interface Bone {
  name: string
  parent: string
  pivot: XY
  contour: number[]
  depth: number
  uv?: number[]
}
export type Leg = { hip: XY; knee: XY; ankle: XY; bones: [string, string, string] }
export interface Skeleton {
  stance: 'duelist' | 'quadruped'
  spine: XY
  bones: Bone[]
  legs: Leg[]
  tip?: XY
}

const duelist: Skeleton = {
  stance: 'duelist', spine: [260,301], tip: [38,34],
  legs: [
    { hip: [232,319], knee: [180,362], ankle: [197,420], bones: ['frontHip','frontKnee','frontFoot'] },
    { hip: [290,320], knee: [351,381], ankle: [399,448], bones: ['rearHip','rearKnee','rearFoot'] },
  ],
  bones: [
    { name:'frontHip', parent:'root', pivot:[232,319], depth:5, contour:[
      140,351,176,318,203,303,214,315,217,331,227,344,241,351,238,363,216,373,192,395,157,401,136,376] },
    { name:'frontKnee', parent:'frontHip', pivot:[180,362], depth:4, contour:[
      163,360,190,344,211,352,217,375,238,380,219,417,207,434,169,424,177,400,157,390] },
    { name:'frontFoot', parent:'frontKnee', pivot:[197,420], depth:6, contour:[
      185,405,200,405,216,395,211,446,161,466,122,459,121,434,166,423] },
    { name:'rearHip', parent:'root', pivot:[290,320], depth:7, contour:[
      287,336,305,346,325,343,345,327,354,349,354,366,371,372,363,414,329,407,303,385,282,355] },
    { name:'rearGuard', parent:'rearHip', pivot:[290,320], depth:-1, contour:[
      270,299,313,304,347,330,355,370,329,385,296,367,275,334],
      uv:[186,329,201,323,209,332,207,345,191,355,179,353,174,343] },
    { name:'rearKnee', parent:'rearHip', pivot:[351,381], depth:6, contour:[
      328,379,349,361,405,381,417,414,430,455,380,467,367,423,336,402] },
    { name:'rearFoot', parent:'rearKnee', pivot:[399,448], depth:8, contour:[
      370,447,393,422,432,447,454,489,424,509,367,494] },
    // The guard covers the far shoulder and belt in the master. Use UVs
    // from the opposite shoulder, greave and chest for those joint overlaps.
    { name:'farArm', parent:'spine', pivot:[201,206], depth:3, contour:[
      226,191,209,161,174,156,151,151,157,202,168,226,192,243,205,219,221,211],
      uv:[281,180,307,150,344,149,372,143,361,185,369,209,334,236,313,218,304,207] },
    { name:'farSleeve', parent:'farArm', pivot:[174,245], depth:1, contour:[
      175,192,199,219,191,249,164,282,134,273,142,244,161,233],
      uv:[189,392,208,389,216,407,204,431,174,426,185,410,191,402] },
    { name:'farElbow', parent:'farArm', pivot:[174,245], depth:2, contour:[
      130,256,149,264,176,279,154,308,161,340,102,354,87,308] },
    { name:'waist', parent:'spine', pivot:[260,301], depth:7, contour:[
      193,280,211,234,251,199,310,210,320,262,303,321,268,343,220,319],
      uv:[309,215,289,227,274,252,252,245,231,231,211,220,242,206,280,182] },
    { name:'hipPlate', parent:'spine', pivot:[260,301], depth:6, contour:[
      188,302,211,271,258,261,305,281,341,330,308,364,264,338,229,352,199,339],
      uv:[165,350,183,328,199,321,207,329,206,339,202,345,193,353,180,367,167,360] },
    { name:'torso', parent:'spine', pivot:[260,301], depth:9, contour:[
      203,215,222,182,310,115,334,144,322,216,315,240,311,258,297,274,277,262,259,261,230,244,210,230] },
    { name:'upperArm', parent:'spine', pivot:[330,202], depth:13, contour:[
      276,197,286,169,322,121,381,135,375,204,366,233,354,251,334,249,326,241,308,229,298,210,279,216] },
    { name:'elbow', parent:'upperArm', pivot:[345,249], depth:14, contour:[
      322,267,335,246,351,225,400,207,398,275,371,311,349,327,309,319,302,294,323,278] },
    { name:'wrist', parent:'elbow', pivot:[313,316], depth:17, contour:[
      281,322,299,295,320,283,340,307,337,335,320,345,304,346,293,338] },
    { name:'blade', parent:'edgePlane', pivot:[313,316], depth:16, contour:[
      36,24,65,74,117,130,129,166,161,204,188,224,213,238,226,245,239,253,251,265,
      269,272,267,259,293,270,309,282,314,300,297,329,269,321,285,365,267,362,260,377,
      243,355,218,333,219,318,205,301,177,279,150,264,128,254,104,254,81,219,29,137,20,65] },
  ],
}

const quadruped: Skeleton = {
  stance:'quadruped', spine:[268,314],
  legs: [
    { hip:[269,292], knee:[253,366], ankle:[268,427], bones:['frontHip','frontKnee','frontFoot'] },
    { hip:[179,340], knee:[176,389], ankle:[146,423], bones:['rearHip','rearKnee','rearFoot'] },
    { hip:[402,330], knee:[418,377], ankle:[431,425], bones:['farHip','farKnee','farFoot'] },
  ],
  bones: [
    { name:'shell', parent:'spine', pivot:[268,314], depth:5, contour:[
      98,151,145,145,154,47,231,73,255,39,335,53,404,94,448,151,426,198,437,260,427,315,
      391,363,346,390,314,402,284,408,257,371,210,382,151,355,112,323] },
    { name:'backPaw', parent:'root', pivot:[317,400], depth:1, contour:[
      268,374,334,375,364,438,311,446,270,407] },
    { name:'rearHip', parent:'root', pivot:[179,340], depth:6, contour:[
      144,341,174,311,204,302,216,340,215,388,202,403,161,409,143,380] },
    { name:'rearKnee', parent:'rearHip', pivot:[176,389], depth:4, contour:[
      124,373,148,362,179,375,190,400,175,433,114,431] },
    { name:'rearFoot', parent:'rearKnee', pivot:[146,423], depth:5, contour:[
      110,419,140,403,175,412,192,462,101,465] },
    { name:'farHip', parent:'root', pivot:[402,330], depth:3, contour:[
      378,351,403,290,434,298,437,337,429,381,397,395,382,374] },
    { name:'farShoulder', parent:'farHip', pivot:[402,330], depth:1, contour:[
      370,312,401,297,431,318,430,372,404,389,385,366],
      uv:[257,305,291,300,307,324,287,354,267,351,248,335] },
    { name:'farKnee', parent:'farHip', pivot:[418,377], depth:2, contour:[
      385,371,423,355,434,320,460,334,469,415,446,434,396,423] },
    { name:'farFoot', parent:'farKnee', pivot:[431,425], depth:3, contour:[
      400,410,434,401,460,409,509,431,497,475,392,464] },
    { name:'frontHip', parent:'root', pivot:[269,292], depth:10, contour:[
      226,261,247,242,248,219,277,240,305,265,323,307,309,343,286,366,237,362,223,334,240,289] },
    { name:'frontKnee', parent:'frontHip', pivot:[253,366], depth:11, contour:[
      190,323,230,352,242,343,269,358,285,365,295,413,305,431,234,444,226,414,196,391,209,383] },
    { name:'frontFoot', parent:'frontKnee', pivot:[268,427], depth:12, contour:[
      228,429,247,415,267,411,293,420,319,437,339,476,230,478] },
  ],
}

export const jointArt = new Map<string, Skeleton>([
  ['d79c40bc5ceffd493de9087277d3ccda5a335db5c9d2b5ceb3db2eed7bde9790', duelist],
  ['0ae73a9954f0f65e9429ab8f22dfe62b69faebedf90824682efea5b4dfc2309c', quadruped],
])
