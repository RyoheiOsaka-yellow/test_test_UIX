# 3D モデルのクレジット（models/）

元ファイルを Web 向けに最適化しています（ポリゴン削減・テクスチャ縮小・meshopt 圧縮、一部は不要な地面メッシュやアニメーションを削除）。

| ファイル | 元モデル | 作者 | ライセンス | 出典 |
|---|---|---|---|---|
| mill.glb | Cutter Machine | Francesco Coldesina | CC BY 4.0 | https://sketchfab.com/models/ea44a8bafd6e4beb87e3258e5e308007 |
| turn.glb | CNC Machine | canhoto.appu | CC BY 4.0 | https://sketchfab.com/models/c4adbed644704e378779b610127e2e97 |
| punch.glb | EMZ 3612 MII | vexhibition | CC BY 4.0 | https://sketchfab.com/models/08c38d43b01f4840887ff8495062b715 |
| lathe.glb | Lathe Machine | Centurion University | CC BY 4.0 | https://sketchfab.com/models/ff59679ac00248868e8236f39848eb55 |
| irb.glb | IRB 2400 Industrial Robot (UPDATED) | RJGonzalez23 | CC BY 4.0 | https://sketchfab.com/models/7d43d485dbc342cb9359cb68a9dfa93a |
| rb_work_*.glb / rb_off_*.glb / rb_anim_*.glb | Microsoft Rocketbox Avatar Library | Microsoft（Rocketbox Studios） | MIT | https://github.com/microsoft/Microsoft-Rocketbox |

Sketchfab のモデルは Objaverse 1.0（allenai/objaverse）収録分から取得しました。
punch.glb と irb.glb は実在製品を模したモデルで、構想上の代表機として置いています（機種選定を意味しません）。

実行時にネットワークから読み込むモデル（フォークリフト、パレット、工具類など）は NVIDIA SimReady（CC BY 4.0）で、
https://huggingface.co/datasets/codepawl/simready-glb から取得しています。

工作機械・板金・溶接・洗浄・乾燥炉・三次元測定機・AMR は FabKit（https://fabkit.dev/、CC BY 4.0、ブランドは架空）のモデルで、
https://huggingface.co/datasets/alaaeldakrory/fabkit から実行時に読み込みます。各機械の表記は「"<機械名>" by FabKit, licensed under CC BY 4.0」です
（設備の詳細カードの「3D モデル」に表示）。

人物は tools/convert_rocketbox.mjs で軽量化し（骨の整理・ポリゴン削減・テクスチャ縮小・meshopt 圧縮）、動きは 15 fps に間引いて男女別の 1 ファイルにまとめています。MIT ライセンスの全文は LICENSE-Rocketbox.md にあります。

素材と空（img/tex/）は Poly Haven（https://polyhaven.com/、CC0）を tools/make_textures.py で加工したものです。接地の陰は N8AO（CC0）を使っています。
