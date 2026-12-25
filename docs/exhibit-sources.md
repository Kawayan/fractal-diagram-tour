# 図形の解説の出典

図形ごとの解説（`src/diagrams/exhibit-notes.js`）に書いた人名、年、式、次元、由来を確かめた資料の一覧。2026年12月に、本文か、検索結果に示された抜粋を読んで確かめた。
「計算」で始まる行は、資料に頼らず、このアプリが描く式から計算して確かめた内容。次元と式の多くは `tests/exhibit-formulas.test.mjs` が毎回確かめ直す。

解説を直すときは、ここにも出典を足す。資料どうしが食い違うときは、どちらを採ったかと理由を書く。

## 画面模様

### オーロラ模様（bloom）

- [Pitch circularity — Wikipedia](https://en.wikipedia.org/wiki/Pitch_circularity) — シェパードが1964年に発表した、上がり続けて聞こえる音
- [Shepard tone — Wikipedia](https://en.wikipedia.org/wiki/Shepard_tone) — 上の音が消える間に下から次の音が加わる仕組み

### 星紋（rosette）

- [Alhambra, Sala de los Reyes — Tilingsearch, MIT](https://tilingsearch.mit.edu/HTML/data8/PG365.html) — アルハンブラ宮殿の八方向の星の文様
- [Crystallographic restriction theorem — Wikipedia](https://en.wikipedia.org/wiki/Crystallographic_restriction_theorem) — 繰り返し模様が持てる回転対称は2・3・4・6回だけ

### 格子回廊（labyrinth）

- [Maze Generation: Eller's Algorithm — Jamis Buck](https://weblog.jamisbuck.org/2010/12/29/maze-generation-eller-s-algorithm) — 本文と著者のコメント。輪がなく、どの二点も一通りの道だけでつながる迷路を perfect maze（完全迷路）と呼ぶこと
- [Maze generation algorithm — Wikipedia](https://en.wikipedia.org/wiki/Maze_generation_algorithm) — 輪のない迷路はグラフの全域木にあたること
- 計算: 中心までの道が一本だけで、光の糸がそれをたどることは `tests/pattern-shaders.test.mjs` で確かめている

### 波紋（ripples）

- [Young's interference experiment — Wikipedia](https://en.wikipedia.org/wiki/Young%27s_interference_experiment) — 1801年の発表。二重スリットの実験の発表はその後
- [On the Theory of Light and Colours（T. Young） — Project Gutenberg](https://www.gutenberg.org/cache/epub/79490/pg79490-images.html) — 1801年11月の講演。光の干渉と、薄い膜の色の説明

### 七宝つなぎ（shippo）

- [shippoumon — JAANUS](https://aisf.or.jp/~jaanus/deta/s/shippoumon.htm) — 正倉院の染織品（756年）、平安時代の截金、七宝焼に由来するという説には証拠がないこと
- [型紙　七宝文 — 文化遺産オンライン](https://online.bunka.go.jp/heritages/detail/588607) — 「四方」が転じたという説
- [七宝文 — Wikipedia](https://ja.wikipedia.org/wiki/七宝文) — 同じ説

### 青海波（seigaiha）

- [seigaiha — JAANUS](https://projects.mcah.columbia.edu/jaanus/record/seigaiha) — 群馬県出土の埴輪の衣服、漆で描いた青海勘七に由来するという説
- [青海波 — Wikipedia](https://ja.wikipedia.org/wiki/青海波) — 雅楽の舞の衣装に由来するという説
- [模様が意味するもの — 国立国会図書館 NDLイメージバンク](https://www.ndl.go.jp/imagebank/column/moyo) — 似た文様が古代ペルシャにもあり、名の由来は定まっていないこと

### 麻の葉（asanoha）

- [asanoha — JAANUS](https://aisf.or.jp/~jaanus/deta/a/asanoha.htm) — アジア各地に古くからあり、麻に見立てたのは日本だけであること、五代目岩井半四郎
- [「麻の葉模様」は、江戸の女子にも大人気だった — 和樂web](https://intojapanwaraku.com/?p=127824) — 1809年（文化6年）の八百屋お七の舞台、産着に使う理由
- [Truncated hexagonal tiling — Wikipedia](https://en.wikipedia.org/wiki/Truncated_hexagonal_tiling) — 30度・30度・120度の三角形による同じ敷き詰め

### 亀甲（kikko）

- [藤ノ木古墳鞍金具文様の考察 亀甲繋ぎ文（勝部明生、2000年） — 全国遺跡報告総覧](https://sitereports.nabunken.go.jp/article/116924) — 藤ノ木古墳の馬具の亀甲つなぎ
- [藤ノ木古墳 — Wikipedia](https://ja.wikipedia.org/wiki/藤ノ木古墳) — 6世紀後半の古墳であること
- [kikkoumon — JAANUS](https://aisf.or.jp/~jaanus/deta/k/kikkoumon.htm) — 平安時代の貴族の装束
- [The Honeycomb Conjecture（T. C. Hales） — arXiv](https://arxiv.org/abs/math/9906042) — 1999年の証明。予想が古代ローマまでさかのぼること

### チューリング模様（turing）

- [Reaction–diffusion system — Wikipedia](https://en.wikipedia.org/wiki/Reaction%E2%80%93diffusion_system) — チューリングの1952年の論文
- [A reaction–diffusion wave on the skin of the marine angelfish Pomacanthus（近藤滋、浅井理人、1995年） — Nature 376, 765–768](https://doi.org/10.1038/376765a0) — タテジマキンチャクダイの縞の動き
- [Complex Patterns in a Simple System（J. E. Pearson、1993年） — arXiv](https://arxiv.org/abs/patt-sol/9304003) — グレイ・スコット模型の式、F と k の意味

## 複素平面

### マンデルブロ集合（mandelbrot）

- [Mandelbrot set — Wikipedia](https://en.wikipedia.org/wiki/Mandelbrot_set) — ブルックスとマテルスキーの1978年の図、1980年のマンデルブロ、ドゥアディとハバードによる命名
- [Brooks and Matelski — Mu-Ency](https://mrob.com/pub/muency/brooksandmatelski.html) — 最初の図の発表の経緯
- [Who Discovered the Mandelbrot Set?（J. Horgan、1990年） — Scientific American](https://www.scientificamerican.com/article/mandelbrot-set-1990-horgan/) — 誰が最初に見つけたかをめぐる議論
- [The boundary of the Mandelbrot set has Hausdorff dimension two（宍倉光広、1991年） — arXiv](https://arxiv.org/abs/math/9201282) — 境界の次元が2であること
- [The Hausdorff dimension of the boundary of the Mandelbrot set and Julia sets（1998年） — Annals of Mathematics 147](https://annals.math.princeton.edu/articles/12909) — 上の論文の完成版

### ジュリア集合（julia）

- [Gaston Julia — MacTutor](https://mathshistory.st-andrews.ac.uk/Biographies/Julia/) — 1918年の199ページの論文と大賞、ファトゥの独立した研究
- [A History of Fractal Geometry — MacTutor](https://mathshistory.st-andrews.ac.uk/HistTopics/fractals) — 計算機のない時代の研究であること
- [Fatou, Julia, Montel, le Grand Prix des sciences mathématiques de 1918, et après…（M. Audin、英語版） — Université de Strasbourg](https://audin.pages.math.unistra.fr/livres/fatou-julia-en.pdf) — 1918年の賞と二人の関係

### バーニングシップ（ship）

- [Burning Ship Fractal — MathWorld](https://mathworld.wolfram.com/BurningShipFractal.html) — ミヒェリッチュとレスラーの1992年の論文
- [バーニングシップ・フラクタル — Wikipedia](https://ja.wikipedia.org/wiki/バーニングシップ・フラクタル) — 人名の片仮名表記

### ニュートン・フラクタル（newton）

- [Approximations of continuous Newton's method: An extension of Cayley's problem（Jacobsen、Lewis、Tennis、2007年） — Electronic Journal of Differential Equations](https://ejde.math.txstate.edu/conf-proc/15/j1/jacobsen-tex) — ケイリーが1879年に二次と三次について書いたこと
- [Lakes of Wada — Wikipedia](https://en.wikipedia.org/wiki/Lakes_of_Wada) — どの境界の点にもすべての領域が集まる性質

### マルチブロ集合（multibrot）

- [Multibrot set — Wikipedia](https://en.wikipedia.org/wiki/Multibrot_set) — 式と次数ごとの形
- [Cross-sections of multibrot sets（L. Baribeau、T. Ransford） — arXiv](https://arxiv.org/abs/1701.05535) — (d − 1) 回の回転対称と、一つにつながっていること
- [Strong bifurcation loci of full Hausdorff dimension（T. Gauthier） — arXiv](https://arxiv.org/abs/1103.2656) — 正則な有理式の族なら分岐の境目の次元がいつも最大になるという、タン・レイとマクマレンの結果。境界の次元が2であることはここから分かる

### トライコーン（tricorn）

- [Tricorn (mathematics) — Wikipedia](https://en.wikipedia.org/wiki/Tricorn_(mathematics)) — クロウらの1989年の論文、ミルナーが三次式の図で見つけたこと
- [Multicorns are not Path Connected（J. Hubbard、D. Schleicher） — arXiv](https://arxiv.org/abs/1209.1753) — ミルナーの命名、中の二点をいつも曲線で結べるとは限らないこと
- [Non-landing parameter rays of the multicorns（稲生啓行、S. Mukherjee） — arXiv](https://arxiv.org/abs/1406.3428) — 研究の経緯、中根静男の1993年の証明
- [反多項式写像族の力学系の研究（中根静男、1995年度） — KAKEN](https://kaken.nii.ac.jp/report/KAKENHI-PROJECT-07640258/076402581995jisseki) — 人名の漢字表記

### フェニックス（phoenix）

- [Second Julia sets of complex dynamical systems in C²（宇敷重広） — 京都大学](https://www.math.kyoto-u.ac.jp/~ushiki/papers/SecondJulia.pdf) — 本人によるフェニックスの説明と、1988年の論文（IEEE Transactions on Circuits and Systems 35(7), 788–789）
- [Phoenix Julia — Paul Bourke](https://paulbourke.net/fractals/phoenix_julia/) — 0.5667 と −0.5 という係数
- [フラクタルの世界（宇敷重広、1987年） — 国立国会図書館サーチ](https://ndlsearch.ndl.go.jp/en/books/R100000002-I000001904908) — 人名の漢字表記

### ケルト（celtic）

- [Simon0026bFXplugin（panzerboy66） — SourceForge](https://sourceforge.net/projects/s6bfxplugin/) — 作図ソフトの追加機能の説明。実部だけを絶対値にする式
- [Fractals/kallesfraktaler — Wikibooks](https://en.wikibooks.org/wiki/Fractals/kallesfraktaler) — 別の作図ソフトにも入っていること
- 計算: 左端の枝の形と、中に現れる小さな写しの形は、このアプリの図を拡大して確かめた

### バッファロー（buffalo）

- [Simon0026bFXplugin（panzerboy66） — SourceForge](https://sourceforge.net/projects/s6bfxplugin/) — 作図ソフトの追加機能の説明。両方を絶対値にする式と、バーニングシップ、ケルトとの違い
- [Fractals/kallesfraktaler — Wikibooks](https://en.wikibooks.org/wiki/Fractals/kallesfraktaler) — 別の作図ソフトにも入っていること
- 計算: (|x| + i|y|)² = x² − y² + 2i|xy| なので、バーニングシップは二乗の虚部だけを絶対値にした式と同じになる。水平の線の上下で形が違うことは、このアプリの図を拡大して確かめた

### ラムダ集合（lambda）

- [Fractal aspects of the iteration of z → λz(1 − z) for complex λ and z（B. Mandelbrot、1980年） — UC Santa Cruz](https://people.ucsc.edu/~rmont/classes/chao/2013/Orig_Papers/Mandelbrot.pdf) — 論文の題名と式
- 計算: c = λ/2 − λ²/4 で z² + c の式に移り、λ と 2 − λ は同じ c になる。この対応は λ = 1 のほかでは次元を変えないので、境界の次元はマンデルブロ集合と同じ2

### Novaフラクタル（nova）

- [Newton fractal — Wikipedia](https://en.wikipedia.org/wiki/Newton_fractal) — ダービシャーが1990年代半ばに考えたこと、式と出発点
- [The Mandelbrot set is universal（C. McMullen、2000年） — Harvard DASH](https://dash.harvard.edu/entities/publication/73120378-8223-6bd4-e053-0100007fdf3b) — 有理式の族の分岐の境目に、マンデルブロ集合の写しが無数にあること

### Magnetフラクタル（magnet）

- [Fractal structure of zeros in hierarchical models（Derrida、De Seze、Itzykson、1983年） — Journal of Statistical Physics 33](https://link.springer.com/doi/10.1007/BF01018834) — 複素数の温度とジュリア集合
- [The Mandelbrot Set in a Model for Phase Transitions（H.-O. Peitgen、P. H. Richter、1985年） — Lecture Notes in Mathematics 1111](https://people.mpim-bonn.mpg.de/zagier/files/doi/10.1007/BFb0084581/chapter06.pdf) — この式と、c に当たる q が一つ一つの磁石の取れる状態の数であること、デリダらの1983年の論文

### ブッダブロ（buddha）

- [The Buddhabrot Technique — Melinda Green](https://superliminal.com/fractals/bbrot/) — 1993年に本人が考えたことと、ガーディの命名
- [Buddhabrot — Wikipedia](https://en.wikipedia.org/wiki/Buddhabrot) — 最初の名がガネーシャだったこと、座った仏陀に似ていること

## 線・円・平面図形

### コッホ雪片（koch）

- [Who Invented von Koch's Snowflake Curve?（Y. Demichel、2023年） — arXiv](https://arxiv.org/abs/2308.15093) — コッホの論文に閉じた雪片の図はなく、カスナーとニューマンの1940年の読み物で広まったこと
- [Koch Snowflake — MathWorld](https://mathworld.wolfram.com/KochSnowflake.html) — 面積が最初の三角形の8/5倍になること

### シェルピンスキーのギャスケット（triangle）

- [Sierpiński Sieve — MathWorld](https://mathworld.wolfram.com/SierpinskiSieve.html) — 1915年の論文、パスカルの三角形との関係
- [Sierpinski Triangles in Stone on Medieval Floors in Rome（E. Conversano、L. Tedeschini Lalli、2011年） — Università Roma Tre](https://iris.uniroma3.it/handle/11590/145871) — ローマの教会の床のモザイク
- [On the Sierpinski triangle and its generalizations（L. De Carli、A. Echezabal、I. Morell） — arXiv](https://arxiv.org/abs/2506.20456) — 同じ床の例

### シェルピンスキーのカーペット（carpet）

- [On a Cantor curve which contains a one-to-one and continuous image of any given curve（W. Sierpiński、1916年、K. W. Booth による英訳） — Georgia Tech](https://sites.gatech.edu/kbooth8/files/2021/08/sierpinskitranslation_1.pdf) — どんな平面の曲線の写しも含むこと
- [Sierpiński Carpet — MathWorld](https://mathworld.wolfram.com/SierpinskiCarpet.html) — 面積と次元

### アポロニウスの円充填（apollonian）

- [Descartes' theorem — Wikipedia](https://en.wikipedia.org/wiki/Descartes%27_theorem) — 1643年のエリーザベト王女への手紙
- [Hausdorff dimension of the Apollonian gasket（P. Vytnova、C. Wormell、2024年） — arXiv](https://arxiv.org/abs/2406.04922) — 次元の値
- [The local-global conjecture for Apollonian circle packings is false（Haag、Kertzer、Rickards、Stange） — arXiv](https://arxiv.org/abs/2307.02749) — 曲率 −1、2、2、3 から始まる、すべて整数の円充填
- 計算: 描いている円の曲率がすべて整数になること

### 円反転フラクタル（inversion）

- [Schottky group — Wikipedia](https://en.wikipedia.org/wiki/Schottky_group) — 交わらない円の反転が作る群
- [Kleinian group — Wikipedia](https://en.wikipedia.org/wiki/Kleinian_group) — 極限集合が飛び飛びの点の集まりになること
- [Hausdorff dimension and conformal dynamics III: Computation of dimension（C. McMullen、1998年） — Harvard DASH](https://dash.harvard.edu/server/api/core/bitstreams/7312037c-490c-6bd4-e053-0100007fdf3b/content) — 三つの円の反転が残す点の集まりの次元と、その計算法
- 計算: 三つの円と直角に交わる円は反転で動かないので、残る点はその円の上にある。描いている円（中心は一点から等距離 1、半径 0.84）では、一つの円がその円から切り取る弧は約114.3度で、次元は約0.782

### クライン群の極限集合（kleinian）

- [Indra's Pearls, with Caroline Series and Dave Wright — David Mumford](https://www.dam.brown.edu/people/mumford/beyond/indra.html) — 著者自身による2002年の本の紹介
- [Indra's Pearls (book) — Wikipedia](https://en.wikipedia.org/wiki/Indra%27s_Pearls_(book)) — 題名の由来、1980年代の計算機による探究

### マスキット・スライス（maskit）

- [Pleating coordinates for the Teichmüller space of a punctured torus（L. Keen、C. Series） — arXiv](https://arxiv.org/abs/math/9201263) — 境界の分数の並び方の理論（完成版は1993年の Topology 32, 719–749）
- [Cusps in Complex Boundaries of One-dimensional Teichmüller Space（宮地秀樹） — Stony Brook University](https://www.math.stonybrook.edu/preprints/ims01-06.pdf) — ライトらの1980年代後半の作図、分数ごとに一つのとがった点
- [The Maskit embedding of the twice punctured torus（C. Series） — arXiv](https://arxiv.org/abs/0808.2119) — 群の式とマスキットの埋め込み

### 双曲タイリング（hyperbolic）

- [Poincaré disk model — Wikipedia](https://en.wikipedia.org/wiki/Poincar%C3%A9_disk_model) — 1868年のベルトラミと1882年のポアンカレ
- [Circle Limit III — Wikipedia](https://en.wikipedia.org/wiki/Circle_Limit_III) — エッシャーがコクセターの論文の図から作ったこと
- [More "Circle Limit III" Patterns（D. Dunham、2006年） — University of Minnesota Duluth](https://www.d.umn.edu/~ddunham/dunbrid06.pdf) — 版画に使われた敷き詰めの種類

### ヘイウェイのドラゴン曲線（dragon）

- [Dragon curve — Wikipedia](https://en.wikipedia.org/wiki/Dragon_curve) — 1966年のNASAの物理学者たちと1967年のガードナーの連載、境界の次元
- [Four Dragon Curves Cover the Plane — Indiana University](https://math.indiana.edu/research/gallery/heighway.html) — 四本で方眼のすべての辺をちょうど一度ずつ通ること
- [The Heighway Dragon Revisited（S.-M. Ngai、N. Nguyen、2003年） — Georgia Southern University](https://digitalcommons.georgiasouthern.edu/math-sci-facpubs/602) — 大きさの違う同じ形のかたまりが、一点ずつでつながること

### ピタゴラスの木（pythagoras）

- [De ware geschiedenis van de boom van Pythagoras — Ars et Mathesis](https://www.arsetmathesis.nl/wp/wp-content/uploads/2016/09/De-ware-geschiedenis-van-de-BOOM-VAN-PYTHAGORAS.pdf) — ボスマンの職業と1942年の製図板
- 計算: 45度の木の枝先を作る二つの変換は、レヴィのC曲線を作る二つの変換と、拡大と平行移動で一致する

### ゴスパー曲線（gosper）

- [Peano-Gosper Curve — MathWorld](https://mathworld.wolfram.com/Peano-GosperCurve.html) — 規則と、ガードナーの1976年の連載
- [Gosper Island — MathWorld](https://mathworld.wolfram.com/GosperIsland.html) — 七つで √7 倍の同じ形になること、境界の次元
- [Gosper curve — Wikipedia](https://en.wikipedia.org/wiki/Gosper_curve) — 愛称フロースネークの由来
- [Crinkly Curves（B. Hayes、2013年） — American Scientist](https://www.americanscientist.org/sites/americanscientist.org/files/2013416124139665-2013-05Hayes.pdf) — 1970年代という時期

### ヒルベルト曲線（hilbert）

- [Crinkly Curves（B. Hayes、2013年） — American Scientist](https://www.americanscientist.org/sites/americanscientist.org/files/2013416124139665-2013-05Hayes.pdf) — 初めて図が示されたこと、配達の順番や印刷への応用
- [Hilbert curve — Wikipedia](https://en.wikipedia.org/wiki/Hilbert_curve) — 1891年の論文と規則

### ムーア曲線（moore）

- [On Certain Crinkly Curves（E. H. Moore、1900年） — Transactions of the American Mathematical Society 1, 72–90](https://webhomes.maths.ed.ac.uk/~v1ranick/papers/moore.pdf) — 論文の題名と、ペアノとヒルベルトの曲線を調べた内容
- [Moore Curve — MathWorld](https://mathworld.wolfram.com/MooreCurve.html) — 輪になった曲線がこの論文にあること

### ペアノ曲線（peano）

- [Peano curve — Wikipedia](https://en.wikipedia.org/wiki/Peano_curve) — 1890年の論文が、面を埋める曲線の最初の例であること
- [Crinkly Curves（B. Hayes、2013年） — American Scientist](https://www.americanscientist.org/sites/americanscientist.org/files/2013416124139665-2013-05Hayes.pdf) — 1877年のカントール、論文に図がないこと

### レヴィのC曲線（levy）

- [Lévy C curve — Wikipedia](https://en.wikipedia.org/wiki/L%C3%A9vy_C_curve) — チェザロ（1906年）、ファーバー（1910年）、レヴィ（1938年）
- [The Hausdorff dimension of the boundary of the Lévy dragon（P. Duvall、J. Keesling） — arXiv](https://arxiv.org/abs/math/9907145) — 境界の次元
- [Lévy Fractal — MathWorld](https://mathworld.wolfram.com/LevyFractal.html) — 境界の次元の値

### コッホ曲線（kochline）

- [Helge von Koch — MacTutor](https://mathshistory.st-andrews.ac.uk/Biographies/Koch/) — 1904年の論文
- [Sur une courbe continue sans tangente, obtenue par une construction géométrique élémentaire（1904年） — IREM de La Réunion](http://iremi.univ-reunion.fr/IMG/pdf/von_koch_1904.pdf) — 論文の本文
- [Fractal Curves: From the Esoteric to the Ubiquitous（K. Falconer、2016年） — Gresham College](https://www.gresham.ac.uk/sites/default/files/2016-10-27_KennethFalconer.pdf) — ワイエルシュトラスの例との関係

### ター・ドラゴン曲線（terdragon）

- [Terdragon — MathWorld](https://mathworld.wolfram.com/Terdragon.html) — デイヴィスとクヌースの1970年の論文
- [List of fractals by Hausdorff dimension — Wikipedia](https://en.wikipedia.org/wiki/List_of_fractals_by_Hausdorff_dimension) — 境界の次元
- 計算: 境界の辺の数が世代ごとに2倍になること、六本で三角形の格子の辺をちょうど一度ずつ通ること

### シェルピンスキーの矢じり曲線（arrowhead）

- [Sierpiński Arrowhead Curve — MathWorld](https://mathworld.wolfram.com/SierpinskiArrowheadCurve.html) — 規則と、ギャスケットに近づくこと

### ミンコフスキー曲線（minkowski）

- [Minkowski sausage — Wikipedia](https://en.wikipedia.org/wiki/Minkowski_sausage) — マンデルブロの命名、次元、アンテナへの応用。MathWorld の Minkowski Sausage は次元約1.365の別の曲線

### 二次コッホ島（kochisland）

- [The Algorithmic Beauty of Plants, Chapter 1（P. Prusinkiewicz、A. Lindenmayer、1990年）](http://algorithmicbotany.org/papers/abop/abop-ch1.pdf) — マンデルブロの本から採った二次コッホ島の規則
- [How Long Is the Coast of Britain?（B. Mandelbrot、1967年） — Science 156, 636–638](https://ui.adsabs.harvard.edu/abs/1967Sci...156..636M/abstract) — イギリス西海岸の約1.25
- 計算: 9本の線分と、両端の距離 √17 から求めた次元。自分自身に触れないことと、面積が変わらないこと

### カントール・ダスト（cantor）

- [Cantor set — Wikipedia](https://en.wikipedia.org/wiki/Cantor_set) — ヘンリー・スミスの1874年と、カントールの1883年の論文
- [Cantor Dust — MathWorld](https://mathworld.wolfram.com/CantorDust.html) — 平面の場合の次元

### フォード円（ford）

- [Fractions（L. R. Ford、1938年） — American Mathematical Monthly 45, 586–601](https://webhomes.maths.ed.ac.uk/~v1ranick/papers/ford.pdf) — 円の半径、接する条件、重ならないこと
- [Ford circle — Wikipedia](https://en.wikipedia.org/wiki/Ford_circle) — 群馬県の1824年の算額

### ペンローズ・タイル（penrose）

- [Penrose tiling — Wikipedia](https://en.wikipedia.org/wiki/Penrose_tiling) — 1974年の発表、枚数の比、同じ並びが必ず見つかること、シェヒトマンの発見
- 計算: 五枚のタイルの星の向きが二通りだけであること

### ピンホイール・タイリング（pinwheel）

- [The pinwheel tilings of the plane（C. Radin、1994年） — arXiv](https://arxiv.org/abs/math/9310234) — コンウェイの分け方と、向きが無限にあることの証明
- [Pinwheel tiling — Wikipedia](https://en.wikipedia.org/wiki/Pinwheel_tiling) — メルボルンのフェデレーション・スクエア
- 計算: 大きな三角形の直角をはさむ二辺が、小さな三角形の斜辺だけでできていること

### アンマン–ビーンカー・タイリング（ammannBeenker）

- [Ammann–Beenker tiling — Wikipedia](https://en.wikipedia.org/wiki/Ammann%E2%80%93Beenker_tiling) — アンマン、1982年のビーンカー、1987年の準結晶、四次元の格子からの投影

## 成長・数理

### バーンズリーのシダ（fern）

- [Barnsley fern — Wikipedia](https://en.wikipedia.org/wiki/Barnsley_fern) — 1988年の『Fractals Everywhere』、手本にしたチャセンシダの仲間、四つの変換
- [Barnsley's Fern — MathWorld](https://mathworld.wolfram.com/BarnsleysFern.html) — 係数
- 計算: 二番目の変換の倍率は √(0.85² + 0.04²) ≈ 0.851

### ロージー・フラクタル（rauzy）

- [Rauzy Fractal — MathWorld](https://mathworld.wolfram.com/RauzyFractal.html) — 1982年の論文、境界の次元 1.0933…
- [Rauzy fractal — Wikipedia](https://en.wikipedia.org/wiki/Rauzy_fractal) — 平面を周期的に埋めること、三つの部分の相似
- [Topological properties of a class of cubic Rauzy fractals（B. Loridant、2016年） — Osaka Journal of Mathematics 53(1)](https://ir.library.osaka-u.ac.jp/repo/ouka/all/58859/ojm53_01_161.pdf) — 境界の性質

### 拡散律速凝集（dla）

- [Diffusion-limited aggregation — Wikipedia](https://en.wikipedia.org/wiki/Diffusion-limited_aggregation) — ウィッテンとサンダーの1981年の論文、次元
- [Fractal Structures of Zinc Metal Leaves Grown by Electrodeposition（松下貢ほか、1984年） — Physical Review Letters 53, 286](https://link.aps.org/doi/10.1103/PhysRevLett.53.286) — 亜鉛の葉の次元
- [Dimensions, Maximal Growth Sites and Optimization in the Dielectric Breakdown Model（Mathiesen、Jensen、Bakke、2007年） — arXiv](https://arxiv.org/abs/0712.1739) — 誘電破壊モデルでは指数によって次元が変わること

### フラクタルフレーム（flame）

- [The Fractal Flame Algorithm（S. Draves、E. Reckase、2003年）](https://flam3.com/flame_draves.pdf) — 式、対数による明るさ
- [Fractal flame — Wikipedia](https://en.wikipedia.org/wiki/Fractal_flame) — 1992年という年
- [Scott Draves — Wikipedia](https://en.wikipedia.org/wiki/Scott_Draves) — 1999年からの「Electric Sheep」

### ホフスタッターの蝶（butterfly）

- [Hofstadter's butterfly — Wikipedia](https://en.wikipedia.org/wiki/Hofstadter%27s_butterfly) — 1976年の論文、式、p/q で q 本の帯になること
- [Hofstadter's butterfly turns 50: a fractal hiding in quantum matter — Physics World](https://physicsworld.com/a/hofstadters-butterfly-turns-50-a-fractal-hiding-in-quantum-matter/) — 大学院生のときに卓上計算機で求め、手で描いたこと
- [The Ten Martini Problem（A. Avila、S. Jitomirskaya） — Annals of Mathematics 170](https://annals.math.princeton.edu/2009/170-1/p08) — 無理数ではカントール集合になること
- [Pythagorean Triplets, Integral Apollonians and The Hofstadter Butterfly（I. Satija） — arXiv](https://arxiv.org/abs/1802.04585) — 分数の並びとの関係

### 高木曲線（takagi）

- [明治期に日本人が理解した至る所微分不可能な連続関数（河野敬雄、2022年） — 数学史シンポジウム](https://tsadahiro.github.io/sugakushi/sympo32/32_kono.pdf) — 1903年の2ページの論文と当時の事情
- [The Takagi Function and Its Properties（J. C. Lagarias） — arXiv](https://arxiv.org/abs/1112.4205) — 最大値 2/3、グラフの次元1、ファン・デル・ワールデンの1930年の例

### Markus–Lyapunovフラクタル（lyapunov）

- [Lyapunov fractal — Wikipedia](https://en.wikipedia.org/wiki/Lyapunov_fractal) — マルクスとヘスの1989年の論文、式と符号の意味

### ロジスティック写像の分岐図（logisticBifurcation）

- [Simple mathematical models with very complicated dynamics（R. May、1976年） — Nature 261, 459](https://www.nature.com/articles/261459a0) — 式と、早く教えるべきだという訴え
- [Mitchell Feigenbaum — MacTutor](https://mathshistory.st-andrews.ac.uk/Biographies/Feigenbaum/) — 1975年に電卓で見つけた約4.669
- [Logistic map — Wikipedia](https://en.wikipedia.org/wiki/Logistic_map) — 周期3が始まる 1 + √8

### ピーター・デ・ヨング（dejong）

- [Peter de Jong Attractors — Paul Bourke](https://paulbourke.net/fractals/peterdejong/) — 式と名前
- [Computer Recreations（A. K. Dewdney、1987年7月） — Scientific American](https://www.scientificamerican.com/article/computer-recreations-1987-07/) — 紹介した連載
- [Old and new results on density of stable mappings（M. A. S. Ruas、2022年） — arXiv](https://arxiv.org/abs/2201.03888) — ホイットニーが1955年に示した、折り目と尖点だけが安定して現れること

### Cliffordアトラクター（clifford）

- [Clifford Attractors — Paul Bourke](https://paulbourke.net/fractals/clifford/) — 式と、ピックオーバーの名
- [Old and new results on density of stable mappings（M. A. S. Ruas、2022年） — arXiv](https://arxiv.org/abs/2201.03888) — 二本の縁が角で合わさること

### Gumowski–Mira 写像（gumowskiMira）

- [Recurrences and Discrete Dynamic Systems（I. Gumowski、C. Mira、1980年） — Lecture Notes in Mathematics 809](https://link.springer.com/doi/10.1007/BFb0089135) — 二人の著書
- [Mira — Visual SibFU](https://online.oberon.org/ready/276) — 1973年、CERNの加速器の粒子の運動のために使われたこと
- [Gumowski-Mira attractor — Paul Bourke](https://paulbourke.net/fractals/GumowskiMira) — 式
- 計算: μ = −0.48 では、どの翼の点も次の計算で隣の翼へ移ること

### エノン写像（henon）

- [A two-dimensional mapping with a strange attractor（M. Hénon、1976年） — Communications in Mathematical Physics 50, 69–77](https://doi.org/10.1007/BF01608556) — 式と、ローレンツの方程式の代わりに作った目的
- [Hénon map — Wikipedia](https://en.wikipedia.org/wiki/H%C3%A9non_map) — ボックス次元 1.261 ± 0.003
- [Common Chaotic Systems — J. C. Sprott](https://sprott.physics.wisc.edu/chaos/comchaos.htm) — リアプノフ次元 1.25827
- 計算: 固定点での縮む向きの固有値は約0.156で、その逆数が約6.4

### Ikeda写像（ikeda）

- [池田写像 — Wikipedia](https://ja.wikipedia.org/wiki/池田写像) — 1979年と1980年の論文、共同研究者の漢字表記
- [Optical Turbulence: Chaotic Behavior of Transmitted Light from a Ring Cavity（1980年） — Physical Review Letters 45, 709](https://scilit.com/publications/6ef5d516fa5e12b814d0faa9d81f963a) — 論文の題名と、出てくる光が不規則になること
- [Ikeda map — Wikipedia](https://en.wikipedia.org/wiki/Ikeda_map) — 簡単にした式
- 計算: リアプノフ指数は約0.507と約−0.718で、次元は約1.71。一回の計算で面積は 0.9² = 0.81 倍

### Tinkerbell写像（tinkerbell）

- [Tinkerbell map — Wikipedia](https://en.wikipedia.org/wiki/Tinkerbell_map) — 式と、名前の由来がはっきりしないこと
- [Tinkerbell Is Chaotic（A. Goldsztejn、W. Hayes、P. Collins、2011年） — SIAM Journal on Applied Dynamical Systems 10(4)](https://epubs.siam.org/doi/10.1137/100819011) — 計算機による証明
- 計算: リアプノフ指数は約0.200と約−0.500で、次元は約1.40

### Lシステムの植物（plant）

- [The Algorithmic Beauty of Plants, Chapter 1（P. Prusinkiewicz、A. Lindenmayer、1990年）](http://algorithmicbotany.org/papers/abop/abop-ch1.pdf) — 規則と角括弧の意味、細胞分裂との対応
- [Pillars of theoretical biology: ‘Mathematical models for cellular interaction in development, I and II’（P. Prusinkiewicz、2025年） — Journal of Theoretical Biology 609](https://algorithmicbotany.org/papers/Lindenmayer2025.pdf) — 1968年の論文と、糸状の生物を扱ったこと

### セル・オートマトン（automaton）

- [A New Kind of Science, Notes（S. Wolfram）](https://wolframscience.com/nksonline/page-955f/) — ルール90とルール150の次元
- [Cellular automaton — Wikipedia](https://en.wikipedia.org/wiki/Cellular_automaton) — ウルフラムの1983年の論文、256通りの規則と番号
- [Elementary cellular automaton — Wikipedia](https://en.wikipedia.org/wiki/Elementary_cellular_automaton) — ルール90とパスカルの三角形の関係

## 立体

### メンガーのスポンジ（menger）

- [Menger Sponge — MathWorld](https://mathworld.wolfram.com/MengerSponge.html) — 1926年、体積と次元
- [Menger sponge — Wikipedia](https://en.wikipedia.org/wiki/Menger_sponge) — 次元の研究の中で示されたこと、どんな曲線も含むこと
- [Knots Inside Fractals（Broden、Espinosa、Nazareth、Voth、2024年） — arXiv](https://arxiv.org/abs/2409.03639) — どんな結び目も途中の段階のスポンジに作れること
- [Teen Mathematicians Tie Knots Through a Mind-Blowing Fractal — Quanta Magazine](https://www.quantamagazine.org/teen-mathematicians-tie-knots-through-a-mind-blowing-fractal-20241126/) — 研究当時、著者の三人が高校生だったこと

### シェルピンスキーの四面体（tetra）

- [Tetrix — MathWorld](https://mathworld.wolfram.com/Tetrix.html) — 次元2、変わらない表面積、辺の向きから見ると面が埋まること
- [Tetrahedral kite — Wikipedia](https://en.wikipedia.org/wiki/Tetrahedral_kite) — 1907年の3393個の凧
- [Alexander Graham Bell's Tetrahedral Kites (1903–9) — The Public Domain Review](https://publicdomainreview.org/collection/alexander-graham-bell-s-tetrahedral-kites-1903-9/) — ベルの四面体の凧

### マンデルバルブ（bulb）

- [Mandelbulb — Wikipedia](https://en.wikipedia.org/wiki/Mandelbulb) — 2009年のホワイトとナイランダー、式、三次元に複素数と同じ計算がないこと
- [Meet the Mandelbulb — Scientific American](https://www.scientificamerican.com/blog/cocktail-party-physics/meet-the-mandelbulb/) — 発表の経緯
- 計算: 極の軸のまわりに 360/7 度回しても、式が変わらないこと

### マンデルボックス（box）

- [Mandelbox — Wikipedia](https://en.wikipedia.org/wiki/Mandelbox) — 2010年のトム・ロウ、式、倍率 −1.5 に現れるほかのフラクタルの形
- [What is a Mandelbox](https://sites.google.com/site/mandelbox/what-is-a-mandelbox) — 式、マンデルブロ集合と同じ調べ方、何次元でも作れること

### 四元数ジュリア集合の断面（quatjulia）

- [History of quaternions — Wikipedia](https://en.wikipedia.org/wiki/History_of_quaternions) — 1843年のハミルトン
- [Generation and display of geometric fractals in 3-D（A. Norton、1982年） — ACM SIGGRAPH History Archives](https://history.siggraph.org/?p=106343) — 四元数のジュリア集合の最初の図
- [Ray tracing deterministic 3-D fractals（J. Hart、D. Sandin、L. Kauffman、1989年） — ACM SIGGRAPH History Archives](https://history.siggraph.org/?p=119380) — 距離の見積もりによる速い描き方
- [Quaternion Julia Fractals — Paul Bourke](https://paulbourke.net/fractals/quatjulia/) — 式と定数

### 万華鏡IFS（kifs）

- [Distance Estimated 3D Fractals (III): Folding Space（M. Hvidtfeldt Christensen、2011年）](https://blog.hvidtfeldts.net/index.php/2011/08/distance-estimated-3d-fractals-iii-folding-space/) — knighty が掲示板で発表したこと、折り返して一点だけを追う方法、回転を加えたときの変化
- [Kaleidoscopic IFS — Syntopia](https://blog.hvidtfeldts.net/index.php/category/kaleidoscopic-ifs/) — 2010年6月の紹介記事
- [Kaleidoscopic (escape time IFS) — Fractal Forums](https://www.fractalforums.com/sierpinski-gasket/kaleidoscopic-(escape-time-ifs)/30) — 2010年5月に始まった元の話題（掲示板は止まっていることがある）

### ローレンツ・アトラクター（lorenz）

- [When the Butterfly Effect Took Flight — MIT Technology Review](https://www.technologyreview.com/2011/02/22/196987/when-the-butterfly-effect-took-flight/) — 0.506127 と 0.506 の話
- [The Hidden Heroines of Chaos — Quanta Magazine](https://www.quantamagazine.org/the-hidden-heroines-of-chaos-20190520/) — エレン・フェッターとマーガレット・ハミルトン
- [A Rigorous ODE Solver and Smale's 14th Problem（W. Tucker、2002年） — Foundations of Computational Mathematics](https://link.springer.com/doi/10.1007/s002080010018) — アトラクターが本当にあることの証明
- [Common Chaotic Systems — J. C. Sprott](https://sprott.physics.wisc.edu/chaos/comchaos.htm) — リアプノフ次元 2.06215

### レスラー・アトラクター（rossler）

- [Rössler attractor — Wikipedia](https://en.wikipedia.org/wiki/R%C3%B6ssler_attractor) — 1976年の論文、掛け算が一か所だけであること、飴を引き伸ばす機械
- [Knots and Chaos in the Rössler System（E. Igra） — arXiv](https://arxiv.org/abs/2306.04772) — 同じ経緯
- [Common Chaotic Systems — J. C. Sprott](https://sprott.physics.wisc.edu/chaos/comchaos.htm) — リアプノフ次元 2.0132
- 計算: 外側から始まる一周ほど高く上がり、次の一周が内側から始まること

### トーマス・アトラクター（thomas）

- [Hyperchaos & Labyrinth chaos: Revisiting Thomas-Rössler systems（V. Basios、C. G. Antonopoulos） — arXiv](https://arxiv.org/abs/1810.06137) — 生物学者トーマスのフィードバック回路の研究
- [Thomas' cyclically symmetric attractor — Wikipedia](https://en.wikipedia.org/wiki/Thomas%27_cyclically_symmetric_attractor) — 1999年の論文、b が摩擦に当たること、b = 0 の動き
- 計算: リアプノフ指数から求めた次元は約2.01

### Aizawaアトラクター（aizawa）

- [Resonant Tori, Transport Barriers, and Chaos in a Vector Field with a Neimark-Sacker Bifurcation（E. Fleurantin、J. D. Mireles James） — arXiv](https://arxiv.org/abs/1905.08828) — 相澤洋二の論文にこの式がないこと、ラングフォードの1984年の論文、0.8 と 0.95 の違い
- [Langford System — MathWorld](https://mathworld.wolfram.com/LangfordSystem.html) — 式
- [退職教員 — 早稲田大学 物理学科](https://www.phys.waseda.ac.jp/wps/retired) — 人名の漢字表記
- 計算: 軌道は中心の管の中を上へ、外側を下へ進む。リアプノフ指数から求めた次元は、2000万〜4000万歩の計算で 2.285〜2.289
