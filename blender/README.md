# Blenderで仕上げる
1. ダウンロードしたZIPを展開します。house.glbは家・家具・素材・現在のカメラです。
2. パソコンでBlenderを開き、「Scripting」→「Open」でfinish.pyを開き、「Run Script」を押します。
3. ファイル選択でhouse.glbを選びます。新しいシーンに読み込み、Cyclesを設定します。
4. F12で画像を作成します。「Render」→「Render Image」でも操作できます。完成後は画像ウィンドウの「Image」→「Save As」で保存します。
5. プロジェクトを残す場合は「File」→「Save As」で別の名前の.blendとして保存します。

Blender 4.2以降を想定しています。互換確認はBlender 3.3.21のCPU版で実施しています。スクリプトを使わず「File」→「Import」→「glTF 2.0」からhouse.glbだけを取り込むこともできます。
Cyclesの照明、ガラス、面取りは演出用の仮設定です。アプリの画面と光や色が変わります。図面認識や家具形状を自動修正する機能ではありません。
全体表示の書き出しでは壁・屋根・天井を含みます。立体間取りで内部を見せたい場合は、アプリで「現在の表示」を選んで書き出してください。
ブラウザー内で書き出すため、図面やモデルは外部に送信されません。スマホはZIPを保存し、MacやPCへ渡して仕上げてください。
Blenderのローカル起動やレンダリングをウェブページから自動実行する機能はありません。

コマンドでも使えます（Blender実行ファイルとパスは環境に合わせて指定してください）。

blender --background --factory-startup --python finish.py -- --input house.glb --output finished.blend --render finished.png

既存の出力ファイルには上書きしません。現在のBlenderシーンを削除せず、新しいシーンを追加します。
Three.js GLTFExporter r170を利用しています。ライセンスはvendor/LICENSE-three.txt。BlenderとglTFでは一部の材質・影・背景の表現が異なります。

仕上げ設定はCycles256サンプルとデノイズです。外周の窓の位置がある新しい書き出しには、窓から入る面光源を追加します。光量と方位は演出用の仮設定で、照度測定ではありません。Blender側で各光源を選んで調整できます。旧ZIPでは窓の追加光源は作りません。光量0で書き出した照明は消灯を維持します。
