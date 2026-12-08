// Traductions japonaises (html). Clé : le texte français, avec {} à la place de chaque valeur insérée.
// Valeur : le texte japonais, avec {0}, {1}… pour ces mêmes valeurs, dans l'ordre voulu.
// Ici : les textes écrits en dur dans index.html (contenu, title, placeholder, aria-label).
// Le nom de l'app (« Chouki Chess ») et les symboles ne sont pas traduits.
export default {
  // En-tête
  "Revenir à l'accueil": 'ホームにもどる',
  "Revenir à l'accueil pour changer de mode": 'ホームにもどってモードを変える',
  'Accueil': 'ホーム',
  'Nouvelle partie': '新しいゲーム',
  'Réglages': '設定',
  'Menu': 'メニュー',

  // Accueil
  "Que veux-tu faire aujourd'hui ?": '今日は何をしますか？',
  'Les échecs avec un coach qui commente tes coups.': 'あなたの手にコメントしてくれるコーチといっしょに、チェスをしましょう。',
  'Thème': 'テーマ',

  // Assistant de démarrage
  '← Accueil': '← ホーム',
  'Afficher les options avancées': 'くわしい設定を表示',
  'Précédent': 'もどる',
  'Suivant': '次へ',

  // Échiquier
  'Évaluation de la position': 'ポジションの評価',

  // Carte du coach
  'Son': 'サウンド',
  "Reculer d'un coup (flèche gauche)": '1手もどる（左矢印キー）',
  "Reculer d'un coup": '1手もどる',
  "Avancer d'un coup (flèche droite)": '1手進む（右矢印キー）',
  "Avancer d'un coup": '1手進む',
  'Indice': 'ヒント',
  'Le coach explique ton dernier coup, ou la position': 'コーチが、あなたの最後の手かポジションを説明します',
  'Explique-moi': '説明して',
  'Pose une question au coach': 'コーチに質問する',
  'Parler au coach': 'コーチに話しかける',
  'Envoyer': '送信',

  // Panneau des ouvertures
  'Ouverture': 'オープニング',
  "Le coach montre chaque coup et l'explique": 'コーチが1手ずつ見せて、説明します',
  '1. Apprendre': '1. 学ぶ',
  'À toi de retrouver les coups, sans flèche': '矢印なしで、あなたが手を思い出して指します',
  '2. Pratiquer': '2. 練習する',

  // Panneau des tactiques
  'Autre problème': '別の問題',

  // Carte d'évaluation
  'Ta position': 'あなたのポジション',

  // Réglages
  'Fermer': '閉じる',
  "Force de l'adversaire": '相手の強さ',
  'En dessous de ce seuil, le coach reste bref : pas de flèches ni de suites de coups': 'この基準より小さいミスでは、コーチは短くコメントします：矢印や手順は出しません',
  'Le coach détaille': 'コーチがくわしく説明するもの',
  'Tout, même les petits écarts': 'ぜんぶ（小さなずれも）',
  'Les erreurs et les gaffes': 'ミスと大きなミス',
  'Seulement les gaffes': '大きなミスだけ',
  'Nombre de coups montrés dans « Meilleure suite » et « Après ton coup, attends-toi à »': '「ベストの手順」と「あなたの手のあとは、こうなりそうです」で表示する手の数',
  'Coups à prévoir dans les suites': '手順で先読みする手の数',
  'Ma couleur (prochaine partie)': 'わたしの色（次のゲーム）',
  'Blancs': '白',
  'Noirs': '黒',
  'Au hasard': 'ランダム',
  'Mettre en pause quand je fais une erreur': 'ミスをしたら一時停止する',
  'Avant ton coup, le coach regarde ce que ton adversaire attaque ou menace : il peut te prévenir, ou te le faire chercher': 'あなたが指す前に、コーチは相手が攻撃しているものやねらっているものを調べます。知らせることも、あなたにさがしてもらうこともできます',
  'Aide sur les menaces': 'ねらいについての助け',
  "M'avertir de toute pièce attaquée": '攻撃された駒をぜんぶ知らせる',
  'Me faire chercher toute pièce attaquée': '攻撃された駒をぜんぶ自分でさがす',
  'Me questionner sur les menaces graves': '大きなねらいについて質問する',
  'Aucune aide': '助けなし',
  "Avant chaque coup, le coach compte les échecs et les prises possibles, pour prendre l'habitude de les regarder": '指す前にいつも、コーチができるチェックと駒取りを数えます。それを見るくせをつけるためです',
  'Rappeler la routine avant de jouer': '指す前に確認することを思い出させる',
  "Après une victoire, l'adversaire devient un peu plus fort ; après une défaite, un peu moins": '勝つと相手は少し強くなり、負けると少し弱くなります',
  "Ajuster la force de l'adversaire à mes résultats": '相手の強さをわたしの結果に合わせる',
  'Le coach parle': 'コーチが話す',
  'Voix': '声',
  "Afficher la barre d'évaluation": '評価バーを表示する',
  'Chaque thème change les couleurs et redessine quelques pièces': 'テーマごとに色が変わり、いくつかの駒の絵も変わります',
  'Classique': 'クラシック',
  'Licornes (rose et mauve)': 'ユニコーン（ピンクとむらさき）',
  'Sorciers (bleu nuit et or)': 'まほうつかい（夜空の青と金）',
  'Hockey (glace et bleu marine)': 'ホッケー（氷の色とネイビー）',
  'Annuler': 'キャンセル',
  'Aucun coup joué.': 'まだ1手も指されていません。',
  'Appliquer': '適用',
  'Profils': 'プロフィール',
  'Afficher les chiffres dans le bilan de partie': 'ゲームのまとめに数字を表示する',
  "À la fin d'une partie, le bilan montre la précision et le compte des coups par qualité. Sans cette option, il reste court et encourageant": 'ゲームが終わると、まとめに正確さと手の質ごとの数が表示されます。このオプションを切ると、短くてはげましてくれるまとめになります',
  'Féliciter les bons réflexes': '良い判断をほめる',
  'Quand ton coup suit un principe (sortir une pièce, contrôler le centre, roquer), le coach te félicite et nomme ce principe': 'あなたの手が原則（駒を出す、中央をコントロールする、キャスリングする）に合っているとき、コーチがほめて、その原則の名前を教えます',

  // Parcours, aide qui suit les progrès
  'Mon parcours': '学習コース',
  "Les étapes à suivre dans l'ordre, du plus utile au plus avancé. La séance du jour te propose toujours la suivante.": 'いちばん役に立つものから上級のものへ、順番に進むステージです。今日の練習では、いつも次のステージが出てきます。',
  "Ajuster l'aide du coach à mes progrès": 'コーチの助けをわたしの上達に合わせる',
  'Après trois parties sans pièce laissée en prise, le coach allège son aide ; si les oublis reviennent, il la renforce': '3ゲーム続けて駒をタダで取られなければ、コーチは助けを少なくします。見落としがまた増えたら、助けを増やします',
};
