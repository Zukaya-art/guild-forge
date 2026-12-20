// パーツ画像の一覧 (export.py の出力)
import p0 from '../out/parts/cape.png';
import p1 from '../out/parts/leg_b.png';
import p2 from '../out/parts/leg_f.png';
import p3 from '../out/parts/torso.png';
import p4 from '../out/parts/head.png';
import p5 from '../out/parts/arm_u.png';
import p6 from '../out/parts/arm_l.png';
import p7 from '../out/parts/sword.png';
import p8 from '../out/parts/pauldron.png';
import p9 from '../out/parts/shield.png';
import p10 from '../out/parts/face_blink.png';
import p11 from '../out/parts/face_hurt.png';
import p12 from '../out/parts/face_ko.png';
export const LIST: [string, string, string][] = [
  ['cape', 'マント (隠れ部分を描き足し)', p0],
  ['leg_b', '奥の脚', p1],
  ['leg_f', '手前の脚', p2],
  ['torso', '胴体 (盾の裏・首を描き足し)', p3],
  ['head', '頭', p4],
  ['arm_u', '上腕・肩当て', p5],
  ['arm_l', '前腕・手', p6],
  ['sword', '剣', p7],
  ['pauldron', '左肩当て', p8],
  ['shield', '盾', p9],
  ['face_blink', '表情: まばたき', p10],
  ['face_hurt', '表情: 痛み', p11],
  ['face_ko', '表情: 戦闘不能', p12],
];
