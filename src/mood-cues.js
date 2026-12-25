import { patternFor } from './patterns.js';

// Words that tell how somebody feels while saying them, by language. Each list has parts of regular expressions between spaces,
// and `_` stands for a space. They are compared with small letters, narrow signs and, in Japanese, hiragana in the place of
// katakana.
// A word in the first list of a feeling is enough. One in the second list needs another hint next to it.
// Many are a part of other words too, or of a name for a thing, so they tell what must not stand around them.
//
// A list only has what means the same nearly everywhere, because a wrong face is worse than none.

const either = (words) => words.trim().split(/\s+/).join('|').replaceAll('_', ' ');
const anywhere = (words = '(?!)') => patternFor(either(words), 'gu');
const asWords = (words = '(?!)') => patternFor(`(?<![a-z'])(?:${either(words)})(?![a-z'])`, 'gu');
const compile = (lists, build) =>
  Object.fromEntries(Object.entries(lists).map(([name, [strong, weak]]) => [name, [build(strong), build(weak)]]));

const JAPANESE = {
  happy: [
    `うれし 嬉し やった(?:[ー~!ぁ]|あ(?!と)) わー+い い[えぇ]ー+い ばんざー*い 万歳 大好き だいすき 幸せ しあわせ 最高(?![気温記録裁潮齢血額値峰級速得点位傑]) 楽し(?:い|かった|すぎ|み)
    たのし(?:い|かった|すぎ|み) ありがと 感謝 感激 さんきゅ おめでと 愛してる 合格 優勝 当選 大成功 らっきー はっぴー うきうき わくわく るんるん 夢みたい 夢が叶 願いが叶 胸がいっぱい 宝物にする 生きててよかった
    (?<!を)待ってました(?=[!ー~]|$) めりーくり[すし] あけおめ (?:^|[、。!?\\s])やった(?=$|[ねよぜ、。]) (?<![てで])やりました(?=[!。]|$) いえい いえーい 喜(?:んで|び|ぶ) よろこ[んび]
    ありがた[いく] 天才 さすが(?!に) えらい(?=[!ね。]|$) 完璧 (?<!と)ばっちり 大満足 お見事 推せる てえてえ てぇてぇ 神すぎ 神げー さいこう (?:さん|みんな|皆|君|あなた)の?おかげ`,
    `すご(?:い(?!雨|風|嵐|音|土砂|寒|暑|熱|痛|嫌|怖|眠|疲|人混み)|ー+[い!]|すぎ) 素晴らし すばらし 素敵 すてき きれい 綺麗 かわい(?!そう) 可愛 好き(?!な|嫌|に[しす使]) 助か(?:る|った|りま)
    (?<![ばらゃ])[よ良]かった(?!ら) 勝った 勝てた 当たった くりあした 成功 おいし 美味し (?<![言思使買会合違])うま(?:い|っ|すぎ) ないす 感動 楽しく 気持ちいい 癒さ 癒やさ ご褒美 ごほうび 面白い おもしろい
    神回 似合[っうい] 満足 安心した ほっとした 尊い ずっと(?:欲し|ほし|待って) (?:やっと|ついに|とうとう)(?=[^、。?]{0,16}!) いい感じ いいね 上手 じょうず えもい ほっと(?=す|しま) (?<![り手])当てた
    (?<![転圧卒打傾])倒した 見事 ごきげん いい日 いい天気`,
  ],
  smile: [
    `こんにち[はわ] こんばん[はわ] おはよ はじめまして 初めまして ようこそ いらっしゃい(?=ませ(?!ん)|[!、。ー~]|$) よろしく ただいま(?=[!、。ー~]|$|戻|帰) おかえり お帰り お疲れ おつかれ ごきげん やっほー
    来てくれて またね ばいばい 行ってらっしゃい いってらっしゃい 行ってきます いってきます お待たせ 久しぶり ひさしぶり お邪魔します 気をつけて(?=ね|!|$) 風邪(?:ひ|引)かない 無理しないで ゆっくりしてい お楽しみに
    ふふ+(?!ん) くすくす のんびり まったり いいですね お大事に また(?:明日|来週|今度|来て|遊|次|会) おやすみ いい夢 和[むみん] なごむ`,
  ],
  laugh: [
    `あはは+ わはは あはっ ははは+ げらげら 爆笑 大笑い 笑っ(?:ちゃ|た|てしま) 笑え(?:る|た|て) 笑い(?:が|すぎ|止|泣|死) 笑うしか (?<![をもが])うける わろた 腹筋(?=崩|が?(?:痛|つ[っり]|死|よじ))
    面白すぎ おもしろすぎ (?<![ぁ-ゖ])つぼっ(?=[たて]) つぼに(?=入|はい|はま|き) (?<!\\p{Script=Han})草(?=$|[!。、~]|生|すぎ) 笑+(?=$|[。!\\s])
    (?<!の)大草原(?=不可避|[!。]|$) (?<!い)じわる じわじわ(?=来る|くる|きた) 笑わせ (?<![ぁ-ゖー])ひー+[!っ] (?<!が)吹き出 (?<![がをもくに])吹い(?=ちゃ|てし|た(?:[!。わよ]|$))
    笑い転げ`,
    `お腹(?:が)?(?:痛|よじ) おなか(?:が)?(?:痛|よじ) ぽんこつ`,
  ],
  sad: [
    `悲し かなし 寂し さびし さみし 淋し (?<![いや])つら[いくすか] (?<![大親])切な[いくす] (?<![いん])せつな 残念 ざんねん 泣(?:き|い|く|け) 涙が しょっく がっかり しょんぼり しょぼん へこ[むん]
    凹[むん] 落ち込 心が(?:折れ|痛) 胸が(?:痛|苦) ぴえん ぐすん しくしく (?<![ぁ-ゖ\\p{Script=Han}])う[うぅ]+(?!ん) うわ[ーあぁ]*ん ごめん(?!くださ) すまない 負けちゃ 負けた もうだめ
    ひとりぼっち 一人ぼっち お別れ 悔し くやし かわいそう 無念 心細 恋しい 申し訳(?:な|ござ|あり(?:ません)?|ご) 名残惜し がーん あーあ 虚し むなし 憂鬱 やらかし 泣ける うるうる ごめ+[!ー。…]
    (?:心|胸)[^、。!?]{0,4}ぽっかり [てで]すみません がっくり しんみり 名残惜`,
    `失敗 会えな さよなら さようなら だめだった 苦し ついてない 最悪 後悔 反省 辛[いくすか] すみません しんどい 中止 調子が(?:悪|わる) (?:消え|壊れ|こわれ|なくなっ|無くなっ|枯れ|終わっ|落ち|落とし|忘れ)ちゃ
    間に合わな やられた 詰んだ 惜し(?=い|かった) おしい 大変(?=だった|でした) 心配 みすった 届かな 台無し 最終回 卒業`,
  ],
  angry: [
    `怒(?:って|った|る|り) むかつ むかむか 腹が?立[つっち] 許しませ ふざけ(?:るな|んな|ないで) いい加減に (?<![でをが])ぷんぷん うるさい(?=[!なぁっ]|$) うざい 黙れ だまれ
    最低(?![気温限賃点値額]|でも|[0-9一二三四五六七八九十]) いらいら いらっと ぶち[きぎ]れ [何なん]+[回度]言 言った(?:よね|でしょ|だろ)(?!うと) (?:^|[。!?\\s])こら(?=[、!っーぁ]|$)
    許[させ](?:な[いか]|ん) ゆる[させ](?:な[いか]|ん) (?<![りしいみびぎちけめせえれべが途池])きれ(?:る|た|て|そう) なめ(?:んな|るな) うっさい うるせ やめろ やめなさい だめでしょ いいかげんに 怒るよ おこだ
    頭に[くき来]`,
    `ひどい ひどすぎ しつこい ずる[いー] なんなの やめて(?=[!よ]|$) もう+[!っ] もー+[!っ] (?<!ごめん|やすみ|休み|かえり|帰り|しゃい)なさい(?=[。!]|$) 荒らし 邪魔 通報 迷惑 ぶろっくします`,
  ],
  surprised: [
    `^え[っー]*[!?] ええ+[!?] (?<![ぁ-ゖー\\p{Script=Han}])え+っ(?![とちせぐじくふへさ]) まさか びっくり(?!まーく|箱) 驚(?:い|き) おどろ 嘘(?=[!?]|でしょ|だろ|$)
    本当(?:に|なの|ですか)?\\? ほんとう?(?:に|なの|ですか)?\\? 信じられな なんだ(?:って|と)[!?] (?:^|[、。!?\\s])(?:何|なに+)[!?]{2} ひゃ(?:[ーあぁ!、]|っ(?![かほき]))
    きゃ(?:[ーあぁ]|っ(?=[!、。ー]|$)) ひえ(?=[ーっえぇ!、~]) なんと[!、] 衝撃 想定外 予想外 初耳 目を疑 なんてこった 何が起き (?<!ぎゃ[ーあぁ])ぎゃ(?:[ーあぁ](?!ぎゃ)|っ(?=[!、。ー]|$))
    ひっ[!。] わっ[!、] なに?これ[!?] なんだこれ 何これ 何事(?=[!?。]|だ|です|かと|$) どゆこと 信じられん 目が点 腰を抜か 心臓(?:が|に悪) 見間違い うわっ?! ^わ[ーあぁっ]*!
    うそ(?=[!?.、]|でしょ|だろ|$) まじ(?:で|か|ですか|かよ)?[!?] まじか(?=[、。])`,
    `いつの間に おお[ーっ!] へえ やば(?:い|っ|すぎ) すごっ どういうこと 聞いてない いきなり 急に 突然 知らなかった 気づかなかった ありえな あり得な 鳥肌 なんで[!?] うわ[ーあぁっ]+(?![!んーあぁっ])
    ^わ[あぁー]+(?!!)`,
  ],
  shy: [
    `恥ずかし はずかし 照れ てれ(?:る|ちゃ) えへへ どきどき どきっ きゅん [顔耳][がからまで]*(?:赤|熱|火) 褒め(?:すぎ|られ|ないで|ても) ほめ(?:すぎ|られ|ないで) もじもじ
    (?:あんまり|あまり|そんなに|じっと|じろじろ)見(?:ないで|られ|ちゃ) 見つめ(?:ないで|られ|ちゃ) 穴があったら からかわない (?:かわいい|可愛い|きれい|綺麗)(?:って|なんて|とか) はずい(?!ぶん) 赤面 あわわ
    はわわ こそばゆい くすぐったい 顔から火 [聞き]かなかったことに (?<!を)噛んじゃ`,
    `にやけ 緊張 もう+、?やめて`,
  ],
  sleepy: [
    `眠[いくた] ねむ[いくた] 寝(?:ちゃいそ|落ち|不足|そう) あくび ふわ[ぁあ] ふぁ[ぁあ] うとうと 疲れた (?<![みりき])つかれた へとへと くたくた すやすや ぐったり おねむ そろそろ寝
    もう寝(?=る(?:[ねよわぞ。!]|$)|ます|よ|なきゃ|ないと|たい) 二度寝 まぶたが 目が(?:しょぼ|開かない|とろ) 睡眠不足 ねみ[ーい] くたびれ へろへろ お眠 すや[ぁー]`,
    `寝(?:る[ねよわ]|ます) お?布団 徹夜 限界 だるい 夜更かし ぼーっと ぼんやり 充電切れ 電池切れ ふらふら 早起き 寝坊 頭[^、。!?]{0,8}(?:回ら|働か)ない`,
  ],
  tsun: [
    `べ、別に 別に(?:いい|[、.]|あんた|嬉しく|そんな|好きじゃ) (?<![\\p{L}\\p{N}])ふん(?=[!っ、。ーだ]|$) ふー*んだ(?!ん) ばか(?=[!っーぁあ。]|$|じゃない) 勘違いしない
    あんたの(?:ため|せい) なんだからね (?:仕方|しょうが|しかた)ないわね つーん ぷいっ 拗ね い?じわる 意地悪 調子に乗らない 勝手にすれば [知し]らない(?=!|っ(?!て)|もん) もう[知し]らない
    む[ーぅ]+(?=[。!、.]|$) (?:^|[、。!?\\s])どうせ(?!なら) べーだ あっかんべ すね(?:ちゃ|て) いじけ ずるい(?=[!。よー]|$)`,
    `ふーん 興味ない 期待してない しょうがないな 仕方ないな 特別に かまって`,
  ],
  wink: [
    `内緒 ないしょ 秘密(?!基地|兵器|結社|主義|保持|交渉|警察|文書) ひみつ(?!きち) なんちゃって (?<![ぁ-ゖ\\p{Script=Han}])てへ(?=[ぺっ!、。~ー]|$) ここだけの なーんて いたずら 当ててみ
    見なかったことに お見通し 誰にも言わない (?<![ぁ-ゖー\\p{Script=Han}])しー+っ 想像にお任せ にしし お楽しみは じらし 気づいちゃった ばれた(?=[?!かー]|$) ふふー*ん (?:引|ひ)っかかった
    (?:だま|騙)された(?=[なね?ー!])`,
    `こっそり 冗談 じょうだん 特別(?:だよ|に) 知りたい\\? 気になる\\? 実は 予告 さぷらいず ふふ+(?!ん|ー)`,
  ],
  genki: [
    `頑張(?:ろ|る|って|りま|れ) がんば(?:ろ|る|って|りま|れ|っ) (?<!て)[行い]くよ(?![うり]) [行い]く[ぞぜ] いっくよ [行い]こう(?=[!ー]|$)
    出発(?=[^、。?]{0,4}!|ー|だ(?![っがけ])|しよ(?!うと)|進行|$) よー+し よっしゃ (?<![ぁ-ゖー\\p{Script=Han}])れっつ ふぁいと えいえい 元気(?:いっぱい|だよ|!) やるぞ やってやる
    負けない(?!で) (?:任|まか)せ(?:て(?=[!。、ー]|$|くだ|下さ|くれ|ちょ|ね|よ|おい|おけ(?!ば))|と(?:け|いて)) 全力 気合い 盛り上が 諦めない 準備はいい やろうじゃな いざ(?=[、!]|出)
    燃え(?=てき|(?:て?る|ろ)[!ーぜねなわ]) 突[撃入](?=[!だー]|しよ|する[ぞよ]|$) かかってこい 負けるもんか (?<!す)ごー+! 勝つぞ
    (?:あなた|君|きみ|みんな)なら[^、。!?]{0,4}(?:でき|大丈夫|い) 踏ん張`,
    `さあ よし(?=[、!]|$) 始め(?:よう|るよ|ます) はじめ(?:よう|るよ) すたーと 応援 挑戦 ちゃれんじ (?<!だ|でし)ろう! (?<!おは|でし)よう! [ごぼ]う! [\\p{Script=Han}か-の][こそもお]う!
    [うくぐすつぬぶむる]ぞ[ーっ]*(?=!|$) まだまだ りべんじ 本気 目指 逆転 おー+! 勝負`,
  ],
};

const CHINESE = {
  happy: [
    `[開开]心(?!果) 快[樂乐] 好棒 太棒 真棒 好耶 (?:^|[,。!?~\\s])耶+(?=[!~,。]|$) [萬万][歲岁] 太好了 最[愛爱] [愛爱](?:你|妳|死|大家) 好[愛爱] 幸福 感[動动] 感激 [謝谢][謝谢]
    多[謝谢] 恭喜 [慶庆]祝 中[獎奖] [贏赢][了啦] [過过][關关][了啦!] 超[讚赞] [興兴][奮奋] 太爽 爽(?=[!啊啦]|$)
    [滿满]足(?!了?[^,。!?]{0,6}(?:[條条]件|[要需]求|[標标][準准]|[規规]定)) [幸][運运] 成真 大成功 [賺赚]到 欣慰 [窩窝]心 [療疗][癒愈] 感[謝谢] [謝谢](?=啦|[囉啰]|[過过]|各位)
    (?<![點点按])[讚赞](?=[啦!喔爆]) [絕绝]{2}子 yyds 神作 [開开][森薰] [愛爱]了[愛爱]了 太牛 (?<![0-9])6{3,}(?![0-9]) [給给]力 [歐欧]皇 [歡欢]呼 好不容易 太[美香酷帥帅暖]
    好[暖甜酷] 高[興兴](?![認认][識识]|[見见]到) 太神[啦了] 感恩 全靠 多[虧亏]`,
    `喜[歡欢] 好吃 美味 好玩 有趣 可[愛爱] 漂亮 [厲厉]害 (?<![給给][你妳他她])好看(?![一书書著着]) 美好 成功 期待 舒服 太[強强] 好香 [讚赞](?![成同助]) 好[美帥帅] 不[錯错](?![過过])
    (?<!什[麼么])了不起(?![喔哦嗎吗啊]) 好消息 [驚惊]喜 棒(?![球子棒糖針针]) 抽到 (?<![切夾夹割燙烫碰])到手 出[貨货][了啦] [終终][於于](?=[^,。?]{0,12}!) 眼眶[^,。!?]{0,3}[熱热]
    好[運运](?![動动用送]) [勝胜]利 上岸 [點点]心 太[會会] 滿意 满意`,
  ],
  smile: [
    `[你妳您]好(?=[啊呀嗎吗嘛哇哦喔噢!,。~?\\s]|我[是叫]|$) ^[你妳您]好(?![像不多難难壞坏笨煩烦臭醜丑討讨厭厌毒狠兇凶吵冷慘惨傻])
    大家(?:好(?=[啊呀!,。~\\s]|我[是叫]|$)|早(?=[啊安!,。~\\s]|$)|午安) 哈[囉啰喽嘍] (?<![好超太很真])嗨(?![起翻爆到]) 早安 [早晚]上好(?=[啊呀!,。~\\s]|$) (?<!端)午安
    [歡欢]迎 [請请]多(?=[多指關关包照支保]) 多多[關关指] 初次[見见] 掰掰 拜拜 (?<![不沒没想])再[見见](?![面到過过嗎吗]) (?:明天|下次)[見见](?![面到]) 辛苦(?:了|大家|你) 我回[來来]了
    好久不[見见] 不客[氣气] 打[擾扰](?:了(?=[!。,~\\s]|$)|一下|[您你妳]了|到[您你妳]) 慢慢[來来] 小心[^,。!?]{0,8}[喔哦~] [記记]得[^,。!?]{1,12}[喔哦~] 嘻嘻
    安安(?=[!~,。]|$|大家|各位) 早[點点](?:睡|休息) (?<![跟和與与][^,。!?]{0,6})[沒没][關关][係系] 慢走 保重 多喝水 [請请]慢用 高[興兴](?:[認认][識识]|[見见]到) 晚安 好[夢梦]`,
  ],
  laugh: [
    `哈{2,} 噗(?:哈|嗤|哧|$) 笑死 笑[翻歪噴喷爛烂瘋疯倒] 笑到 笑出 笑不行 好笑 搞笑 爆笑 大笑 笑不停 [繃绷]不住 (?<![安快])[樂乐]死 [看逗][樂乐]了 太[鬧闹]了 笑[場场] [豬猪]叫 快笑 笑[點点] 笑岔`,
  ],
  sad: [
    `[難难][過过](?![關关]) [傷伤]心 [想要快好大痛]哭 哭(?=[了死出到慘惨爆!~]|$) [嗚呜]+ [淚泪] 可惜 [遺遗]憾 失望 沮[喪丧] 寂寞 孤[單单獨独] 鼻酸 [對对]不[起住] 抱歉 [輸输][了掉慘惨] 完蛋
    [慘惨](?:了|兮|$|[!,]) (?<!宿)[捨舍]不得 不[捨舍] 委屈 痛苦 [難难]受 低落 [絕绝]望 [鬱郁][悶闷卒] 好想你 (?<![思空幻理夢梦])想家(?![裡里人庭中具]) 倒[楣霉] 心情(?:不好|很差) 崩[潰溃]
    不甘心 弄[丟丢] 枯[掉死萎] 白[費费] (?<!小)心(?:好|[裡里])?[痛碎酸] ^唉 唉[,。.!~喔] 心疼 悲[傷伤劇剧慘惨哀] 扎心 破防 (?<![a-z])emo(?![a-z]) [鬱郁]卒 好衰 太衰 [沒没]抽到
    好[嘔呕] 失落 落榜 心[涼凉]`,
    `[離离][開开] 失[敗败] 糟[糕了] 可[憐怜] 再也 想念 [後后]悔 [沒没]救 [壞坏]掉 不[見见]了 [掛挂]了 [陣阵]亡 [團团][滅灭] 歪了 非酋 [慘惨] 差一[點点滴]`,
  ],
  angry: [
    `生[氣气](?!勃|蓬) (?<![天空力勇脾])[氣气][死炸到人] 火大 可[惡恶] [討讨][厭厌](?!啦) (?<!麻)[煩烦](?:死|耶|人|欸|$|[!啊]) 好[煩烦] 吵死 [閉闭]嘴
    (?<![難难])[過过]分(?![手鐘钟析割]) 太扯 (?<!接)受不了 混[蛋帳账] (?<![水煮翻打])[滾滚](?=[!開开]|$) 不爽 不可原[諒谅] [豈岂]有此理 搞什[麼么]
    (?<![就也都經经太足很能])[夠够]了(?=[!喔沒没]|$) 有完[沒没]完 住手 [適适]可而止 忍[無无]可忍 [無无][恥耻] 再[^,。!?]{1,8}就[^,。!?]{0,4}(?:封|踢|禁言|[檢检][舉举]|不客[氣气])
    [給给]我(?:出[來来]|[閉闭]嘴|小心|住手|安[靜静]|[記记]住) [誰谁]准你 [給给][你妳他她]好看 欺人太甚 惹毛 [鬧闹][夠够] [聽听]到[沒没]有?(?=[!?。]|$) [囉啰][嗦唆] [憤愤]怒(?!的小[鳥鸟])`,
    `[惡恶]劣 [沒没][禮礼]貌 [沒没]水[準准] [罵骂] [離离][譜谱] 警告 好[嗎吗]! 不要再 不[准許许] 吵架 [檢检][舉举] 踢出`,
  ],
  surprised: [
    `(?:^|[^\\p{Script=Han}]|[我老的蒼苍噢哦喔啊])天[啊哪吶呐](?![裡里兒儿個个]) 我的(?:天(?=[啊哪吶呐呀!,。~\\s]|$)|[媽妈](?=[呀啊])) [媽妈]呀 真的(?:假的|[嗎吗])?\\?
    真的假的 不[會会]吧 不是吧 怎[麼么]可能 [嚇吓](?:我|死|到|一|了) (?<![還还])[沒没]想到 居然 竟然 (?:^|[,。!?~\\s])什[麼么][?!]+ 什[麼么]鬼 蛤(?=[?!]|$) 咦 [欸诶誒][?!]
    [難难]以置信 太[誇夸][張张] 不敢相信 不敢置信 震[驚惊] 傻眼 想不到(?=[我你妳您他她它牠會会居竟這这,!]|大家) 真想不到 (?<![得看聽听撞])[見见]鬼 [沒没]有?看[錯错]
    [驚惊](?:[訝讶人呆到嚇吓]|[嘆叹](?![號号])) 什[麼么]情[況况] 啥[?!] 活久[見见] [嚇吓][傻壞坏] [見见]到鬼 哇+(?=[!~喔噢賽塞靠]|$) [這这]合理[嗎吗]`,
    `突然 (?<![拒隔斷断])[絕绝]了 [離离][譜谱] 等等 怎[麼么][會会] [神]奇 [這这]也行 哇+(?=[,。.])`,
  ],
  shy: [
    `害羞 害臊 [臉脸耳]朵?(?:好|都|有[點点])*[紅红燙烫熱热] [難难][為为]情 [過过][獎奖] (?:[別别]|不要|不用)[^,。!?]{0,3}[誇夸](?![張张大]) [誇夸](?:我|得|到)
    心跳(?=加速|好快|很快|不已|[漏得]) 小鹿[亂乱] (?<!小)心[動动] [討讨][厭厌]啦 [都得](?:很|有[點点]|好)?不好意思 [鑽钻][進进].{0,3}洞 找[個个]?地洞 [丟丢][臉脸] 出糗 好糗 [尷尴][尬]
    [別别](?:一直)?(?:看我|[盯][著着]) 哪有啦 不敢[當当] [謬谬][讚赞] [當当]作?(?:我)?[沒没](?:[聽听看]到|[說说]|[發发]生)`,
    `[緊紧][張张] [別别][鬧闹]了`,
  ],
  sleepy: [
    `好[睏困](?![難难擾扰惑境]) 想睡 [愛爱][睏困] (?<![貧贫窮穷圍围被])[睏困](?=[了死到得!~]|$) 好累 累(?:了|死|[癱瘫]|垮) 疲[倦憊惫] 瞌睡 哈欠 呵欠 去睡 睡[覺觉]了 要睡 [沒没]睡
    [睜睁]不[開开] [癱瘫](?![瘓痪]) 精疲力 筋疲力 [虛虚][脫脱] 睡眠不足 呵啊 睡[著着] [該该]睡 只睡 [腦脑]袋[當当][機机]`,
    `熬夜 眼皮 眼睛快 [撐撑]不住 [補补]眠 被[窩窝] 加班 [沒没][電电] 放空 [腦脑]袋 [體体]力 趴`,
  ],
  tsun: [
    `哼+(?![著着唱歌了]) (?<![剛刚])才不[是會会要想給给稀] (?<![剛刚])才[沒没](?:有|在) [誰谁](?:要(?=[你妳理啊呀跟喜]|$)|稀罕|跟你) 稀罕 笨蛋 傻瓜 不理[你妳] [懶懒]得理
    [隨随]便(?:你|妳|啦) (?<![減减至])少(?:[來来](?=[!,。~這这]|$)|得意) 要你管 [關关]你(?=[屁什啥]) (?:^|[,。!?~\\s])切[,!~] 又不是[為为]了 [別别][誤误得][會会意]
    勉[為为]其[難难] 想得美 臭美 [誰谁]理[你妳] 不稀罕 什[麼么]了不起 了不起[喔哦嗎吗啊] [嘖啧] 翻白眼 吃醋 [愛爱](?<verb>\\p{Script=Han})不\\k<verb> 不在乎`,
    `[無无]聊 勉[強强] [順顺]便 好啦好啦 可以了吧 行了吧 [無无][言語语] 齁`,
  ],
  wink: [
    `[秘祕]密(?!基地|武器) 偷偷(?:告[訴诉]|跟|[說说]) 悄悄(?:告[訴诉]|[話话]|跟|[說说]) 不告[訴诉] [騙骗]你的 [開开]玩笑 猜猜 你猜 (?<!吹)[噓嘘](?![噓嘘聲声]) 只告[訴诉] [別别]告[訴诉]
    保密 想知道[嗎吗] 你懂的 [別别]跟[^,。!?]{1,5}[說说] 嘿嘿 [賣卖][關关]子 被[你妳][們们]?[發发][現现] (?:^|[,。!?~\\s啊哎呀糟])被[發发][現现]
    (?<![早晚])上[當当](?=了|啦|[囉啰]|$)`,
    `[調调]皮 敬[請请]期待 暗示 偷[瞄看笑] 彩蛋 偷偷`,
  ],
  genki: [
    `加油(?![站機机]) 出[發发](?=[!了囉啰吧]|$) (?<![拿就帶带搬])走吧 走起 [開开]始(?:吧|[囉啰]|[了啦]?!) (?<![進进過过回出下上]|[^一]起|^起)[來来]吧
    (?:^|[,。!?\\s們们家])上[吧啊] 一起(?:努力|加油|[衝冲]) 交[給给]我 (?<![錢钱背書书皮手麵面])包在我 [拚拼]了(?=[!。,~]|$) 元[氣气] 打起精神 振作 全力 [沒没]在怕 不[認认][輸输]
    [熱热]血 [太超好很真夠够][燃嗨] [燃嗨](?:起[來来]|爆|翻) 你(?:一定)?可以的(?![話话]) 不要放[棄弃] [別别]放[棄弃] 放[馬马][過过][來来] (?:[撐撑][頂顶]|[撐撑頂顶挺])住 [奧奥]利[給给]
    [來来][戰战] 必[勝胜] 雄起 振奮 振奋 打[贏赢] [衝冲](?=[啊鴨鸭!~呀]|一波|$) (?<![氣气興兴])[衝冲]{2,} [撐撑][下過过][去] 再[戰战]`,
    `努力 [準准][備备]好了 挑[戰战] [讓让]我[們们] [堅坚]持 [別别]怕 [勝胜]利 再[來来]一[次局把] [幹干][勁劲] [開开]打`,
  ],
};

// An apology, and not one that somebody else has to make.
const APOLOGY =
  "(?:i|we)(?:_(?:must|do|just|really|sincerely)|(?:_want|_have|_need|_would_like|'d_like)_to)?_apologi[sz]e";
const ENGLISH = {
  happy: [
    `yay+ hooray hurray woo+(?:hoo+)? yippee happy glad excited delighted thrilled love_(?:it|this|that|you|your|these|them)
    awesome amazing fantastic wonderful best_(?:day|thing|stream|gift|news)(?:_ever)? so_good thanks thank_you appreciate
    congrat(?:s|ulations) (?:we|i)_(?:won|did_it|made_it|passed) perfect brilliant so_much_fun
    can't_wait(?!_(?:any|much|that_long|all|here)) looking_forward proud grateful nailed_it dreams?_come_true
    merry_(?:christmas|xmas) made_my_(?:whole_)?(?:day|week|month|year|night) means_(?:the_world|so_much|a_lot) yes! yess+
    finally! over_the_moon on_cloud_nine couldn't_be_happier pog+(?:ers)? stoked(?!_(?:the|it|a)\\b) blessed(?!_(?:are|be)_)
    tysm ty thx you're_the_best phenomenal stunning gorgeous epic legendary so_(?:cool|cute|sweet|pretty|kind)
    (?:so|really|very)_touched heartwarming`,
    `great(?!_(?:deal|many|number|britain|war|wall|power|depression|distance)) cute adorable delicious yummy fun(?!_of)
    enjoy(?:ed|ing)? lucky beautiful good_(?:job|news|work) love excellent cool sweet
    i_got_(?:in!|the_(?:job|part|role|tickets?)) finally(?=[^.?]{0,40}!) banger (?:i'm|you're|we're)_on_fire
    (?:this|that)(?:_[a-z]+)?(?:'s|_is|_was)_(?:so_|pure_|straight_|absolute_)?fire goated sounds_(?:great|good|fun)
    what_a_(?:day|game|win|play|save|shot|view) we_beat w(?!\\.) (?<!be_)nice i_(?:really_)?like`,
  ],
  smile: [
    `hello hi hiya good_(?:morning|afternoon|evening) ^(?:morning|afternoon|evening)(?=[,.!]|$|_(?:all|everyone|chat|guys))
    welcome(?:_back)? nice_to_(?:meet|see) (?<=^|[,.!?]_)see_you(?=[,.!]|$|_all)
    see_you_(?:later|soon|tomorrow|next|then|around|tonight) bye(?:-bye)? take_care(?!_(?:of_(?!yoursel)|not|to|when|that)\\b)
    (?<=^|[,.!?]_|and_|please_)have_a_(?:nice|good|great|lovely|wonderful) good_to_see long_time_no_see you're_welcome
    my_pleasure stay_(?:warm|safe|hydrated) don't_forget_to hey_(?:there|everyone|guys|all|chat) howdy greetings what's_up
    no_worries sleep_well sweet_dreams rest_up he(?:he)+ how_are_you(?!_(?:going_to|gonna|so|able|planning|supposed|managing))
    how's_everyone glad_you good_?night nighty`,
  ],
  laugh: [
    `(?:a?ha){2,}h* lol+ lmf?ao+ rofl hilarious hysterical (?:so|too|that's)_funny funniest crack(?:s|ing)?_(?:me_)?up
    laughing_(?:so|too|my) can't_stop_laughing wheezing i_can't_breathe i'm_dying rotfl i'm_dead(?=[,.!]|$|_(?:lol|lmao|haha))
    cackl(?:e|ing) giggl(?:e|ing) bahaha too_funny`,
  ],
  sad: [
    `sad sorry ${APOLOGY} unfortunately miss(?:ed)?_(?:you|him|her|them) crying cried in_tears lonely heartbroken heartbreaking
    disappoint(?:ed|ing) depress(?:ed|ing) upset bad_news (?:we|i)_(?:lost|failed) (?:my_)?heart_(?:hurts|aches|breaks)
    breaks_my_heart bummer devastated let_(?:you|everyone)_down (?:i_)?feel(?:ing)?_(?:bad|awful|terrible|down|blue|empty)
    all_alone oh_no aw+,?_man sob(?:s|bing)? homesick gutted bummed rough_(?:day|week|night) poor_(?:thing|guy|cat|dog|little)
    f_in_the_chat (?:broke|breaks|breaking)_my_heart my_bad don't_want_it_to_end`,
    `goodbye hurts? cry tears i_wish lost gone sucks sigh aw so_close unlucky rip wanted_to died messed_up pain`,
  ],
  angry: [
    `angry mad_at so_mad furious fuming livid annoy(?:ed|ing) frustrat(?:ed|ing) infuriating irritating pissed hate shut_up
    how_dare stop_(?:it|that)! enough! outrageous unacceptable grr+ argh+ fed_up sick_of so_rude (?:last|final)_warning
    leave_(?:me|him|her|them)_alone the_nerve not_(?:okay!|cool)
    (?<=^|[,.!?]_)(?:please_)?(?:stop|quit)_(?!crying|worrying|laughing|smiling|being)[a-z]+ing for_the_last_time
    how_many_times_(?:do|must|have|did|will)_i (?<=^|[,.!?]_)get_lost back_off don't_you_dare what_is_wrong_with
    i'm_(?:so_|absolutely_|literally_)?raging enough_is_enough so_done_with i_mean_it`,
    `ugh+ tired_of damn unfair ridiculous cheat(?:er|ers|ing|ed) rude knock_it_off quit_it cut_it_out get_out timed_out banned
    i_swear`,
  ],
  surprised: [
    `omg oh_my(?:_(?:god|gosh|goodness))? no_way(?=[!?.,]|$) what(?=!|\\?!|\\?\\?) wait,?_what
    what_the(?=_(?:hell|heck|fuck|f|frick|actual|devil)\\b|[.!?,]|$) really(?=\\?) seriously(?=\\?) unbelievable can't_believe
    shock(?:ed|ing) holy_(?:cow|moly|smokes) are_you_(?:kidding|serious) for_real(?=\\?) gasp didn't_expect mind_blown
    speechless out_of_nowhere what_just_happened scared_me (?<!guess_)what$ yikes plot_twist you're_(?:kidding|joking)
    what_on_earth what_in_the_world stunned startled jaws?[-_](?:drop[a-z]*|hit|is_on) say_what didn't_see_that_coming
    no_freaking_way wow+(?=!|$) whoa+(?=!|$) ^huh(?=[?!]) surpris(?:ed|ing)(?!_pikachu)
    (?:i'm|i_am|so|me|literally|totally)_shook`,
    `incredible never_(?:thought|expected|seen) since_when hold_(?:on|up) gosh jeez dang how_did_(?:you|that|he|she|they|we|i)
    wow+(?!!|$) whoa+(?!!|$) wait(?=[,!?])`,
  ],
  shy: [
    `embarrass(?:ed|ing) blush(?:ing)? shy flatter(?:ed|ing) flustered
    (?:my_)?(?:face|cheeks)_(?:is|are)_(?:so_)?(?:red|burning|hot) (?:stop|don't)_(?:staring|stare) you're_too_kind hide_my_face
    oh_stop bashful too_(?:kind|sweet)_(?:to_me|of_you) you_guys_are_(?:too|so)_(?:kind|sweet|nice) butterflies_in_my
    (?:me|got|have)_butterflies pretend_you_didn't`,
    `aww+ awkward nervous u-um forget_that`,
  ],
  sleepy: [
    `sleepy tired(?!_of) exhausted yaw+n+(?:ing)? time_for_bed
    (?<=^|[,.!?]_|i'm_|i_am_|we're_|i'll_|gonna_|i_should_|gotta_|let's_)(?:go|going|off|heading)_to_(?:bed|sleep)
    i_(?:really_|just_)?need_(?:some_|more_|to_)?(?:sleep|a_nap) drowsy can't_keep_my_eyes half_asleep barely_awake all-nighter
    past_my_bedtime i'm_(?:so_|totally_|completely_)?(?:wiped|beat|drained|spent) (?:wiped|drained|knackered)_after
    keep_my_eyes_open knackered running_on_(?:empty|fumes|no_sleep) hit_the_(?:hay|sack) doz(?:e|ed|ing) can't_stay_awake
    (?:^|i'm_|i_am_|we're_|feel_|felt_|feeling_)(?:so_|all_|just_|totally_|completely_)*(?:worn|burned|burnt)_out eyelids
    up_all_night nodding_off`,
    `nap bedtime long_day coffee long_shift snooz(?:e|ing) bed my_brain clocked_out`,
  ],
  tsun: [
    `hmph+ humph whatever(?=[,.!?]|$) it's_not_like idiot dummy baka wrong_idea who_cares not_that_i_cared?
    don't_flatter_yourself if_you_insist suit_yourself see_if_i_care pfft (?<=^|[,.!?]_)as_if(?=[,.!?]|$|_i_care) like_i_care
    don't_get_(?:the_wrong_idea|cocky|used_to_it) (?<=^|[,.!?]_)be_that_way i_guess_you're so_mean meanie pout(?:s|ing)?`,
    `tch jealous so_what`,
  ],
  wink: [
    `(?:a|my|our)_(?:little_)?secret (?:between_you_and|(?:just|only|stays?|(?:this|it))_between)_(?:me|us) just_kidding jk
    guess_what don't_tell_(?:any(?:one|body)|him|her|them|a_soul) psst shh+ lips_are_sealed wouldn't_you_like_to_know teehee
    stay_tuned caught_you hush(?!_money) you_didn't_hear_(?:it|this|that) a_(?:little_)?surprise_for fell_for_it`,
    `secret kidding teas(?:e|ing) sneaky gotcha sneak_peek i_saw_(?:that|you) somebody_has someone_has he(?:he)+`,
  ],
  genki: [
    `let's_(?:go+|do|start|begin|play|get|rock|win|beat) come_on! come_on,_(?:team|guys|everyone|everybody|chat) go_go
    here_we_go you_can_do_(?:it|this) we_can_do_(?:it|this) bring_it_on keep_(?:it_up|going) do_(?:your|my|our)_best
    full_(?:power|speed)(?=!|_ahead|$) charge! never_give_up don't_give_up
    (?:i|we|you)(?:'ve)?(?:_got_this(?=[,.!]|$)|_(?:so|totally)_got_this)
    (?:i'm|am|are|so|we're|super|get|getting)_(?:so_)?pumped hyped fired_up hang_in_there i_believe_in_you we're_so_back
    ready_to_(?:rumble|roll|go)(?=[,.!?]|$) nothing_can_stop go,?_team full_steam rise_and_shine we_can_(?:win|do)_this
    onwards?(?=!) (?:we|here_we|let's)_go_again`,
    `ready come_on let's(?=[^.?]{0,40}!) time_to_(?:win|shine|fight|go|rock|grind) one_more_(?:time|try|round)`,
  ],
};

/** Feelings by the language of a text: for each, the words that are enough and those that need another hint. */
export const FEELINGS = {
  ja: compile(JAPANESE, anywhere),
  zh: compile(CHINESE, anywhere),
  en: compile(ENGLISH, asWords),
};

/**
 * The words among them for the state of a person. Somebody else may be in it, or it is only asked for. All others say what
 * whoever speaks thinks.
 */
export const STATES = {
  ja: patternFor(
    `^(?:${either(`怒 むかつ いらいら いらっと きれそう 泣 涙 悲し かなし 寂し さびし さみし 淋し つら 辛 切な せつな 喜 よろこ しょんぼり しょっく がっかり 落ち込 へこ 凹 悔し くやし
      苦し 心 胸が 恋しい 負け 勝 後悔 反省 しんどい だるい うれし 嬉し 楽し たのし 幸せ しあわせ わくわく うきうき 満足 安心 ほっとした 驚 おどろ びっくり 照れ てれ
      恥ずかし はずかし どきどき 眠 ねむ 寝 疲れ つかれ へとへと くたくた うとうと 笑 頑張 がんば`)})`,
    'u',
  ),
  zh: patternFor(
    `^(?:${either(`[開开]心 高[興兴] 快[樂乐] 幸福 感[動动] [興兴][奮奋] [滿满]足 欣慰 期待 [難难][過过受] [傷伤]心 .?哭 [淚泪] 失望 沮[喪丧] 寂寞 孤 心 鼻酸 委屈 痛苦 低落
      [絕绝]望 [鬱郁] 想家 崩 生?[氣气] 火大 [討讨][厭厌] 好?[煩烦] 不爽 [憤愤]怒 [嚇吓] [驚惊] 震 傻眼 害羞 害臊 [臉脸耳] 好?[睏困] 想睡 [愛爱][睏困] 好?累 疲 瞌睡 哈欠
      呵欠 去?睡 [癱瘫] 熬夜 加班 笑 [輸输赢贏]`)})`,
    'u',
  ),
  en: patternFor(
    `^(?:${either(`happy glad excited delighted thrilled proud grateful enjoyed sad sorry cry cried crying in_tears lonely
      heartbroken disappointed depressed upset (?:i_)?feel angry mad so_mad furious fuming livid annoyed frustrated pissed hate
      shocked surprised stunned startled speechless embarrassed blush shy flattered flustered sleepy tired exhausted yawn drowsy
      worn wiped half barely`)})`,
    'u',
  ),
};

const movement = (words, begin = '') => patternFor(`${begin}(?:${either(words)})`, 'u');
// What answers a question stands at the beginning, perhaps behind a sigh.
const JA_BEGIN = '^(?:[あおえ][っー]*[、。!\\s]+)?';
const ZH_BEGIN = '^(?:[啊喔哦噢欸哎唉][,。!\\s]*)?';
const EN_BEGIN = '^(?:(?:oh|ah|well|hey)[,.!\\s]+)?';

/** Movements of the head that go with words. The first one that fits counts. */
export const MOVEMENTS = {
  ja: {
    shake: movement(
      `いいえ いえ(?=いえ|[、。!]) いや(?=いや|[、ー!だで]|$) ううん 違[うい] ちが[うい] だめ 駄目 無理(?![しをやに]) むり やだ 嫌(?=だ|です) そんなこと(?=は?ない|は?ありません)
      そんなわけ(?!で) ありえな 絶対に?(?=だめ|いや|嫌|無理|違)`,
      JA_BEGIN,
    ),
    bow: movement(
      `よろしくお(?=願|ねが) お願い(?=します|いたし|致し) はじめまして 初めまして ありがと 感謝 申し訳 すみません すいません ごめんなさい 失礼(?=し|いたし) お疲れ様で お世話に 助かり(?=ます|ました) お待たせしま
      お邪魔します いらっしゃい(?=ませ(?!ん)|[!、。ー~]|$) こんにち[はわ] こんばん[はわ] おはようござ`,
    ),
    nod: movement(
      `はい(?![?い]) うん(?=[、。!うそ]|いい|$|[^ぁ-ゖ?ー~]) ええ(?=[、。]|$) そう(?=だ[ねよな]|です|そう|なんだ|なんです|[ねよ]|[、。!]|$) なるほど たしかに 確かに もちろん わかった
      わかりました 分かった 分かりました 了解 りょうかい おっけ ok(?![a-z]) いい(?=よ|です) その通り そのとおり だよね ですよね 承知 かしこまり 賛成`,
      JA_BEGIN,
    ),
    tilt: movement(
      `^うー+ん ^んー+ ^うーむ ^えー*っ*と ^はて どう(?=かな|しよう|だろう|なんだろ|なのかな|すれば|したら) かな[あぁー]*(?=[?。.~]|$) かしら だろう(?=か|\\?|$) [わ分]か?から?な[いく]
      [わ分]か?んない 不思議 なんで(?=[?だかな]) なぜ(?!なら) どうして(?!も) もしかし たぶん 多分 (?<!道に)迷[うっ] っけ(?=[?。]|$)`,
    ),
  },
  zh: {
    shake: movement(
      `不是(?!吧) 不(?=要|行(?!了)|[對对](?![勁劲])|可以|可能|用|准|不|[,!。]|$) 不[會会](?!吧) [沒没]有(?=[,!。啦喔]|$) [沒没][這这]回事
      [別别](?=再|[這这][樣样]|[鬧闹]|碰|[動动]) 千[萬万](?=[別别]|不) [絕绝][對对]不 免[談谈] 想都[別别]想 才不`,
      ZH_BEGIN,
    ),
    bow: movement(
      `[請请]多(?=[多指關关包照支保]) 多多[指關关] [謝谢][謝谢] 感[謝谢] 多[謝谢] [對对]不[起住] 抱歉 (?<![都得很好點点])不好意思 初次[見见] 拜[託托](?=[了啦!。~]|大家|各位|$)
      麻[煩烦](?=你|您|大家) 光[臨临] 失[禮礼] [您你妳]好(?=[呀啊!,。~]|$) 大家(?=好(?:[啊呀!,。~\\s]|我[是叫]|$)|早(?:[啊安上!,。~\\s]|$)|晚上好|午安)`,
    ),
    nod: movement(
      `[對对](?=[啊呀喔哦耶欸啦嘛吧對对,。!~?\\s]|[沒没][錯错]|的(?:[,。!~]|$)|$) [沒没][錯错] 是(?=的|啊|呀|喔|哦)(?!.\\?)
      好(?=[啊呀喔哦噢吧!,。~\\s]|的(?:[!,。~\\s我沒没]|$)|好+(?:[!,。~\\s]|$)|$) 嗯(?=嗯|[,!。]|$) [當当]然 可以(?=[啊呀喔!。,]|的(?![話话])|$) [了瞭]解 明白 知道了
      收到(?=了?(?:[!,。~\\s]|$)) 原[來来](?=如此(?!\\?)|是?[這这][樣样]) 有道理 同意 [確确][實实] [沒没][問问][題题] 就是[說说] [說说]得[對对]`,
      ZH_BEGIN,
    ),
    tilt: movement(
      `^嗯+[.~?] ^呃 不知道 不[曉晓]得 怎[麼么][辦办] [為为]什[麼么] 奇怪 [會会]不[會会] 也[許许] 大概[吧是] 或[許许] 不[確确]定 [讓让]我想(?![起到]) 想想 想一下 [該该]怎[麼么]
      [該该]不[會会] 搞不懂 [選选]哪`,
    ),
  },
  en: {
    shake: movement(
      `no(?=[,.!]|$) nope nah never(?=[,.!]|$) not_(?=really|at_all|now|today|yet|a_chance) absolutely_not definitely_not
      impossible wrong(?=[,.!]|$) out_of_the_question`,
      EN_BEGIN,
    ),
    bow: movement(
      `\\bthank_you \\bthanks_(?=so|everyone|for|a_) \\bi'm_(?:so_|very_|really_|truly_)?sorry \\bso_sorry \\b${APOLOGY}
      \\b(?:my|our)_apolog \\bnice_to_meet \\bpleased_to_meet \\bwelcome(?=_to|_in|,|_everyone|!|_back)
      \\bgood_(?:morning|evening|afternoon)`,
    ),
    nod: movement(
      `(?:yes|yeah|yep|yup|sure|of_course|absolutely|definitely|exactly|certainly|indeed|totally|that's_right|makes_sense)\\b
      (?:ok|okay|alright|all_right|got_it|no_problem|roger|fair_enough|agreed)\\b (?:right|true)(?=[,.!]|$) i_see(?=[,.!]|$)
      i_(?=agree|understand(?:[,.!]|$|_(?:that|you|it|completely|now|what_you|how_you)\\b)) good_(?=point|idea)`,
      EN_BEGIN,
    ),
    tilt: movement(
      `^h+m+\\b ^u+m+\\b ^u+h+\\b ^er+m*\\b ^well(?=[,.]) \\bmaybe \\bperhaps \\bi_wonder \\bnot_(?:so_|too_|quite_)?sure
      \\bi_guess \\bdon't_know \\bdunno \\bhow_come \\bstrange\\b \\bweird\\b \\bconfus \\blet_me_think`,
    ),
  },
};
