# 技術検証 Vol.4.2 Premium Character Animation

王国騎士 (身長 96px・右前向き) を 3 方式で動かして比べる。ゲーム本体 (`src/`) と Vol.1〜4.1 は変更していない。

| 方式 | 作り方 |
| --- | --- |
| A 骨格 | Vol.4.1 の素材。待機・歩行・戦闘待機は当時のシートそのもの。攻撃・強攻撃・被弾などは Vol.4.1 に無いため、同じ姿勢の指示を「平らな絵を回すだけ」の方式で動かした**参考** (`core/rigid.ts`) |
| B 描き起こし | 全コマで胴・手足・盾・剣・マントを姿勢に合わせて描き直す (`core/knight.ts`)。絵の回転は使わない。頭だけは原画の画素に表情と傾きの直しを加える |
| C ハイブリッド | 原画の画素を体の面に載せて姿勢ごとに投影 (`core/relief.ts`)。面が向こうへ回りすぎた部分・剣・マントは B の描き起こしに差し替え、輪郭を引き直し、最後に画素を手直し (`motions/fix.json`) |

B と C はキーポーズを共有する (`core/motions.ts`)。描き起こしは人が筆で描いたものではなく、姿勢ごとに画素を計算するプログラムである。

```
npm run bake    # コマ → assets/{A,B,C}/sheet.png・atlas.json、motions/*.json、assets/report.json
npm run build   # dist/index.html (1 ファイル)
npm run check   # 型検査
npm test        # 自動テスト (約 1 分)。--shots で画面を保存
npm run shots -- out.png attack C 3 8   # 一覧画像
node tools/grid.mjs out.png attack C 7  # 座標付き拡大 (手直し用)
```

`node_modules` は `../armed/node_modules` への参照を作って使う (`ln -s ../armed/node_modules node_modules`)。

## データ

- モーション: `guildforge.motion/1`。コマごとに `ms` (表示時間)・`pose`・`key`/`name`・`fx`・`swap` (パーツの差し替え)・`order` (描画順)・`fix` (画素の手直し) を持つ。
- アトラス: `guildforge.atlas/3`。`[x, y, w, h, 台紙内 x, 台紙内 y]`。台紙 264×192、足元 (132, 168)。

## 制作ツール (プレビュー → 表示 → 制作ツールを開く)

コマの並び・表示時間・姿勢・表情・パーツの差し替え・描画順・画素の手直し・前後のコマの重ね表示・複製と削除と並べ替え・取り消し・端末への保存・JSON の出し入れ・シートの書き出し・比較画面への反映。

## 判断の範囲

自動テストは構造と操作だけを確かめる。資料タブの目視評価は制作した AI によるもので、実機での評価は含まない。
