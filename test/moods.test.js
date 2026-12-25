import test from 'node:test';
import assert from 'node:assert/strict';
import { EXPRESSIONS } from '../src/expressions.js';
import { FEELINGS } from '../src/mood-cues.js';
import { moodOf } from '../src/moods.js';

const faceOf = (text, lang) => moodOf(text, lang).face,
  actOf = (text, lang) => moodOf(text, lang).act;
const check = (read, table) => {
  for (const [text, expected, lang] of table) assert.equal(read(text, lang), expected, `${text} is ${read(text, lang)}`);
};

test('Every feeling that can be read is an expression of the character', () => {
  for (const lists of Object.values(FEELINGS)) for (const name of Object.keys(lists)) assert.ok(name in EXPRESSIONS, name);
});

test('A sentence shows what it says, in each language', () => {
  check(faceOf, [
    ['やったー！合格した！', 'happy'], ['ありがとうございます。', 'happy'], ['おなか痛いくらい笑った、あはは！', 'laugh'], ['寂しいな…', 'sad'],
    ['ふざけるな！', 'angry'], ['えっ！？うそでしょ？', 'surprised'], ['照れるなあ', 'shy'], ['もう眠いよ…', 'sleepy'], ['べ、別にあんたのためじゃない！', 'tsun'],
    ['これはみんなには内緒だよ', 'wink'], ['よーし、がんばるぞ！', 'genki'], ['こんにちは。', 'smile'],
    ['今天真的好開心！', 'happy'], ['笑死我了哈哈哈', 'laugh'], ['好難過喔…', 'sad'], ['氣死我了！', 'angry'], ['天啊，不會吧！', 'surprised'],
    ['別誇我啦，好害羞', 'shy'], ['好睏喔，想睡了', 'sleepy'], ['哼，才不要呢', 'tsun'], ['噓，這是秘密喔', 'wink'], ['大家加油，出發！', 'genki'], ['大家好', 'smile'],
    ['今天好开心！', 'happy'], ['气死我了', 'angry'], ['好难过', 'sad'], ['吓我一跳！', 'surprised'], ['好困啊', 'sleepy'], ['加油！', 'genki'],
    ['Yay, we did it!', 'happy'], ['Hahaha, that is hilarious', 'laugh'], ['I feel so lonely tonight.', 'sad'],
    ['Shut up!', 'angry'], ['No way! Really?', 'surprised'],
    ["I'm blushing...", 'shy'], ['So sleepy...', 'sleepy'], ['Hmph, whatever.', 'tsun'], ["It's our little secret.", 'wink'],
    ["Let's go, everyone!", 'genki'], ['Hello there.', 'smile'],
  ]);
});

test('A plain sentence shows nothing, because a wrong face is worse than none', () => {
  check(faceOf, [
    ['明日は雨が降るそうです。', null], ['次のステージは森の中です。', null], ['今日の最高気温は三十度です。', null], ['好きな食べ物は何ですか？', null], ['宿題をやったあとで行きます。', null],
    ['明天早上八點開始直播。', null], ['我喜歡吃蘋果。', 'smile'], ['開心果一包一百元。', null], ['這題很困難。', null], ['生氣勃勃的早晨。', null],
    ['The next stage is a forest.', null], ['Press the button to start.', null], ['He is a madman in armor.', null],
    ['', null], ['123', null], ['안녕하세요', null],
  ]);
});

test('A word that is only a part of another one shows nothing', () => {
  const plain = {
    'zh-TW': [
      '我們去打棒球吧。', '我接受不了這個結果。', '木頭在燃燒。', '這是我的媽媽。', '老師說話很親切，', '這個 emoji 是新的。', '今天哪裡有下雨？', '我們在聊天啊。', '我不知道耶',
      '不要誇張。', '交通癱瘓了。', '剛才沒有人來。', '誰要喝咖啡？', '小心碎玻璃。', '他是有名的思想家。', '前面有加油站。', '我的錢包在我睡覺時被偷了。', '法律還不允許安樂死。',
      '他老是吹噓自己。', '昨天晚上好冷。', '我切到手了。', '這樣就夠了！', '1666年的火災。', '你好難看', '我想不到辦法。',
    ],
    'zh-CN': ['我接受不了这个结果。', '这是我的妈妈。', '老师说话很亲切，', '好困惑。', '昨天晚上好冷。', '尸体在河边被发现了。'],
    'ja-JP': [
      'コーヒー！', 'ダイエット中です。', 'キャッチボールをしよう。', 'キャッシュカードです。', '年齢のギャップは大きい。', 'エッセイを書きました。', 'この映画はずいぶん昔に観ました。', '朝ごはんを済ませて出かけた。',
      'お金をもうける。', '風が吹いた。', '腹筋を鍛えています。', 'さすがに今日は寒い。', '全部食べきれた。', '本場のプレッツェルです。', 'たいせつな道具です。', '彼が辞めるといううわさです。',
      '空を見つめていた。', '医者に行くように言われた。', '電車は九時に出発します。', '何事もなく終わった。', '最低でも三日かかる。', '犬にかみつかれた。', '言わなきゃよかった。', '何もしてへんで。',
    ],
    'en-US': [
      'The house is on fire.', 'He shook his head.', 'Nobody knows what the future holds.', 'I have to take care of my dog.',
      'Do whatever you want.', 'It looks as if it will rain.',
      'It costs a great deal of money.', 'How many times a day do you eat?', 'He should apologize to her.',
      'They were laughing at him.', 'I got this book yesterday.', 'My shoes are worn out.',
      'It is easy to get lost here.', 'Nobody is perfect.', 'They made fun of me.', 'What time are you going to bed?',
      "Don't tell me what to do.", 'He stoked the fire.',
    ],
  };
  check(faceOf, Object.entries(plain).flatMap(([lang, texts]) => texts.map((text) => [text, null, lang])));
  check(actOf, [
    ['對我來說很難。', null], ['收到你的信了。', null], ['這首歌讓我想起小時候。', null], ['好好休息。', null], ['好的開始是成功的一半。', null], ['可以的話，請打電話給我。', null],
    ['大家好像都很累。', null], ['どうしても行きたい。', null], ['道に迷った。', null], ['無理しないでね。', null], ['うんどう会があります。', null],
    ['先生はいらっしゃいません。', null],
    ['True friends are rare.', null], ["Don't talk to strangers.", null], ['Tom never apologizes.', null],
  ]);
});

test('The same word on its own still shows what it says', () => {
  check(faceOf, [
    ['你好棒！', 'happy'], ['受不了！', 'angry'], ['太燃了！', 'genki'], ['我的媽呀！', 'surprised'], ['天啊！', 'surprised'], ['好耶！', 'happy'],
    ['我才沒有！', 'tsun'], ['好想家喔…', 'sad'],
    ['加油！', 'genki'], ['快樂死了！', 'happy'], ['噓！', 'wink'], ['晚上好！', 'smile'], ['夠了！', 'angry'], ['你好湯姆！', 'smile'],
    ['好困啊', 'sleepy', 'zh-CN'], ['啊，被發現了！', 'wink'],
    ['ひーっ！', 'laugh'], ['えっ、本当？', 'surprised'], ['ぎゃー！', 'surprised'], ['はずい！', 'shy'], ['任せて！', 'genki'], ['まじでうける', 'laugh'],
    ['腹筋崩壊した', 'laugh'], ['さすが！', 'happy'],
    ['もうきれそう', 'angry'], ['レッツゴー！', 'genki'], ['切ない…', 'sad'], ['そんなに見ないで', 'shy'], ['行くよ！', 'genki'], ['出発！', 'genki', 'ja-JP'],
    ['最低！', 'angry', 'ja-JP'], ['つかれた…', 'sleepy'],
    ['That song is fire!', 'happy'], ["I'm shook!", 'surprised'], ['What the heck?', 'surprised'], ['Take care!', 'smile'],
    ['Whatever.', 'tsun'], ['As if!', 'tsun'],
    ['How many times do I have to tell you?', 'angry'], ['I apologize.', 'sad'], ["I'm laughing so hard!", 'laugh'],
    ["You've got this!", 'genki'], ["I'm worn out.", 'sleepy'],
    ['Hey, stop yelling at me!', 'angry'], ["I'm going to bed.", 'sleepy'], ["Don't tell anyone.", 'wink'],
    ['See you tomorrow!', 'smile'],
  ]);
  check(actOf, [
    ['對啊', 'nod'], ['收到！', 'nod'], ['讓我想想', 'tilt'], ['好啊，走吧', 'nod'], ['大家好！', 'bow'], ['どうして？', 'tilt'], ['迷うなあ', 'tilt'],
    ['無理！', 'shake', 'ja-JP'], ['うん、いいよ', 'nod'],
    ['いらっしゃいませ。', 'bow'], ['True.', 'nod'], ['How strange.', 'tilt'], ['I apologize.', 'bow'],
  ]);
});

test('A feeling that somebody denies is not shown', () => {
  check(faceOf, [
    ['全然悲しくないよ。', null], ['怒ってないから大丈夫。', null], ['もう泣かないで。', null], ['うれしくない。', null],
    ['我沒有很難過。', null], ['不要生氣。', null], ['別難過了。', null], ['我不會害羞。', null], ['你開不開心', null],
    ["I'm not sad.", null], ["Don't be angry.", null], ["I didn't really enjoy it.", null], ['I never get tired of this.', null],
  ]);
});

test('What somebody else feels, a question about it and a title are not shown', () => {
  check(faceOf, [
    ['彼はすごく怒っている。', null], ['她很傷心。', null], ['He was furious.', null],
    ['眠い？', null], ['你生氣了嗎？', null], ['Are you tired?', null],
    ['「悲しい夜」という曲です。', null], ['接下來播放《傷心太平洋》。', null], ['The song is called "Happy Together".', null],
  ]);
});

test('What somebody thinks of others is a feeling of their own', () => {
  check(faceOf, [
    ['The food was amazing!', 'happy'], ['She is so cute!', 'happy'], ['彼女の歌は最高だった！', 'happy'], ['老師好厲害！', 'happy'],
    ['My friend is hilarious.', 'laugh'],
    ['My neighbor was really excited.', null], ['隣の人は怒っていた。', null], ['鄰居很生氣。', null],
  ]);
});

test('What only happens under a condition is not shown', () => {
  check(faceOf, [
    ['疲れたら休んでね。', null], ['悲しくなったら歌います。', null], ['負けて怒ったらしい。', null], ['要是角色累了，血條會變色。', null], ['如果你難過的話，可以跟我說。', null],
    ["If you're tired, take a break.", null], ['如果能贏就太棒了！', 'happy'],
  ]);
});

test('A name with a feeling in it is only a name, but the good wishes of a holiday are none', () => {
  check(faceOf, [
    ['The Angry Birds movie is on tonight.', null], ['My cat sat on Sad Story.', null],
    ['I wish you a Happy New Year!', 'happy'], ['Merry Christmas, everyone!', 'happy'], ['明けましておめでとう！', 'happy'],
    ['聖誕快樂！', 'happy'], ['圣诞快乐！', 'happy'],
  ]);
});

test('A loud question is a surprise, and a line that trails off is a sad or a sleepy one', () => {
  check(faceOf, [
    ['もう終わり！？', 'surprised'], ['這是什麼東西？！', 'surprised'], ['Where did that dragon come from?!', 'surprised'],
    ['怒ってる！？', 'surprised'],
    ['いい加減にしろよ！？', 'angry'], ['みんな、準備はいい！？', 'genki'],
    ['データが消えちゃった…', 'sad'], ['徹夜した…', 'sleepy'], ['失敗了...', 'sad'], ['明日は雨…', null],
  ]);
});

test('Somebody who teases or cheers often asks something', () => {
  check(faceOf, [
    ['内緒だよ？', 'wink'], ['猜猜看我買了什麼？', 'wink'], ['Guess what?', 'wink'], ['みんな、準備はいい？', 'genki'], ['別にいいでしょ？', 'tsun'],
  ]);
});

test('What comes after a but counts', () => {
  check(faceOf, [
    ['疲れたけど、楽しかった！', 'happy'], ['雖然很累，但是好開心！', 'happy'], ['I was so happy, but now I feel so lonely.', 'sad'],
    ['雖然很開心，但是有點累。', 'smile'],
  ]);
});

test('A smiley shows the feeling where words do not, and helps those that do', () => {
  check(faceOf, [
    ['明日は雨だって😢', 'sad'], ['今天要加班😭', 'sad'], ['Monday again 😴', 'sleepy'], ['看看這個😂', 'laugh'], ['うれしい😭', 'happy'],
    ['草', 'laugh', 'ja'], ['草', null, 'zh-TW'],
    ['それなw', 'laugh'], ['好累QQ', 'sleepy'], ['已經下班了(´・ω・`)', 'sad'], ['im fuming 😤', 'angry'], ['才不是 😤', 'tsun'],
    ['stop it >///<', 'shy'],
  ]);
});

test('A hint alone is too little, but two of them or a loud voice are enough', () => {
  check(faceOf, [
    ['這個蛋糕很好吃。', 'smile'], ['這個蛋糕好好吃！', 'happy'], ['失敗了。', null], ['すごい！', 'happy'], ['Nice!', 'happy'],
    ['It was a nice place.', 'smile'],
  ]);
});

test('The head nods for a yes, shakes for a no, tilts in thought, and bows for thanks and apologies', () => {
  check(actOf, [
    ['はい、わかりました。', 'nod'], ['うん、そうだね。', 'nod'], ['いいえ、違います。', 'shake'], ['それはだめだよ。', null], ['だめだよ！', 'shake'],
    ['うーん、どうしよう。', 'tilt'],
    ['よろしくお願いします。', 'bow'], ['ごめんなさい。', 'bow'], ['はい？', null],
    ['對啊，就是這樣。', 'nod'], ['對不起！', 'bow'], ['不行，太危險了。', 'shake'], ['不好意思，請問一下。', 'bow'], ['嗯…怎麼辦呢', 'tilt'], ['好的，沒問題。', 'nod'],
    ['好像會下雨。', null],
    ['不會吧！', null], ['是不是你？', null], ['谢谢大家！', 'bow'],
    ['Yes, of course.', 'nod'], ['No, thank you.', 'shake'], ['Nobody knows.', null], ['Hmm, I wonder.', 'tilt'],
    ['Thank you so much!', 'bow'], ['Right, got it.', 'nod'], ['Not really.', 'shake'],
    ['The answer is yes.', null], ['「ありがとう」ボタンは下にあります。', null], ['點一下「好的」就可以。', null], ['メンバー加入、本当に助かります！', 'bow'], ['👍', 'nod'],
    ['お願い🙏', 'bow'], ['🤔', 'tilt'],
  ]);
});

test('It does not matter how wide, how long or in which letters a word is written', () => {
  check(faceOf, [
    ['ヤッター！！', 'happy'], ['ｳﾚｼｲ！', 'happy'], ['すごーーい！', 'happy'], ['HAPPY BIRTHDAY!', 'happy'], ['哈哈哈哈哈哈哈', 'laugh'],
    ['ＹＡＹ！', 'happy'], ['好耶～～', 'happy'],
  ]);
});

test('A very long line does not hold up the page', () => {
  for (const text of [
    'うれし'.repeat(4000), '不'.repeat(1e4), 'a '.repeat(5000), 'ha'.repeat(5000), '「'.repeat(1e4), '哇'.repeat(1e4),
    'very '.repeat(2000) + 'sad',
  ]) {
    const begin = performance.now();
    moodOf(text, 'ja');
    assert.ok(performance.now() - begin < 250, `${text.slice(0, 6)} took ${performance.now() - begin}`);
  }
});
