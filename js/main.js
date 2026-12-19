// ナビアン計算バトル: 画面と各機能の接続。
// 問題・ルール・保存形式は js/data・js/engine・js/game のモジュールが担う。
import { OPERATIONS, UNIT_BY_ID } from "./data/units.js";
import { generateQuestion, questionHints } from "./engine/question-generator.js";
import { Battle } from "./game/battle.js";
import { CHARACTERS, BACKGROUNDS, MONSTER_LIST, MONSTER_BY_ID, ATTRIBUTES, EVOLUTION, STAGE_LABELS, STAGE_ATTACK, attributeOf, baseIdOf, isStrongAgainst, partnerForm, poseImg, GROUP_SCENES, HERO_IMAGE } from "./data/monsters.js";
import { startFurigana, stopFurigana } from "./furigana.js";
import { classifyMistake, MISTAKE_TYPE_LABELS } from "./engine/mistake-types.js";

const $ = id => document.getElementById(id);
const DIFF_LABELS = { easy: "やさしい", normal: "ふつう", hard: "つよい" };
// カテゴリごとの記号と色（ステージ選択の色分け用）
const OPS_META = {
  addition: { symbol: "＋", color: "#e2604d" },
  subtraction: { symbol: "−", color: "#3f7fbf" },
  multiplication: { symbol: "×", color: "#e8930c" },
  division: { symbol: "÷", color: "#4da34a" },
  decimals: { symbol: "0.5", color: "#8e6fc8" },
  fractions: { symbol: "½", color: "#d6699e" }
};
const TRAITS = {
  riku: "バランス型・とくせいなし", sora: "まもり型・受けるダメージがへる",
  kai: "ひらめき型・必殺技がたまりやすい", saku: "回復型・正解するとHP回復",
  tsuki: "スピード型・敵の攻撃がおそくなる", nami: "パワー型・攻撃ダメージアップ"
};

// ===== 設定（従来と共通のキー・形式） =====
// 初期選択は「やさしい」。保存済みの設定がある端末ではそちらを優先する
let settings = { count: 10, difficulty: "easy", sound: true, furigana: true };
try {
  const s = JSON.parse(localStorage.getItem("keisanBattleSettings") || "{}");
  if ([5, 10, 15, 20].includes(s.count)) settings.count = s.count;
  if (DIFF_LABELS[s.difficulty]) settings.difficulty = s.difficulty;
  if (typeof s.sound === "boolean") settings.sound = s.sound;
  if (typeof s.furigana === "boolean") settings.furigana = s.furigana;
} catch (e) {}
function saveSettings() { localStorage.setItem("keisanBattleSettings", JSON.stringify(settings)); }

// ===== 前回の単元・キャラ・カテゴリ（本編用キー。試作キーに残っていれば引き継ぐ） =====
const state = { op: "addition", unit: "add-within-20", char: "riku", battle: null, answer: "", answer2: "", activeField: 1, currentEnemy: null, xpRate: 1, mode: "battle", training: null };
try {
  const p = JSON.parse(localStorage.getItem("keisanBattleLast") || localStorage.getItem("keisanBattleProtoLast") || "{}");
  if (OPERATIONS[p.op]) state.op = p.op;
  // 応用単元を整理した後も、保存済みの単元が現在のカテゴリに属する場合だけ引き継ぐ。
  if (UNIT_BY_ID[p.unit] && UNIT_BY_ID[p.unit].generator !== "future" && OPERATIONS[state.op].units.some(u => u.id === p.unit)) state.unit = p.unit;
  if (CHARACTERS[p.char]) state.char = p.char;
} catch (e) {}
// 単元の再編で「カテゴリと単元が食い違った」記録が残っていたら、今のカテゴリに合う単元に直す。
if (!UNIT_BY_ID[state.unit] || !OPERATIONS[state.op].units.some(u => u.id === state.unit)) {
  const first = OPERATIONS[state.op].units.find(u => u.generator !== "future") || OPERATIONS[state.op].units[0];
  if (first) state.unit = first.id;
}
function saveLast() {
  localStorage.setItem("keisanBattleLast", JSON.stringify({ op: state.op, unit: state.unit, char: state.char }));
}

// ===== 保存データ（従来と共通のキー・形式） =====
let save;
try { save = JSON.parse(localStorage.getItem("keisanBattleSave") || "null"); } catch (e) { save = null; }
if (!save || typeof save !== "object" || Array.isArray(save)) save = { xp: 0, wins: 0, mistakes: [] };
if (typeof save.xp !== "number" || !(save.xp >= 0)) save.xp = 0;
if (typeof save.wins !== "number" || !(save.wins >= 0)) save.wins = 0;
if (!Array.isArray(save.mistakes)) save.mistakes = [];
// 削除された単元の間違い記録は特訓に出せず、克服して消すこともできないので、読み込み時に掃除する。
save.mistakes = save.mistakes.filter(m => m && UNIT_BY_ID[m.unitId]);
save.sessions = Array.isArray(save.sessions) ? save.sessions : [];
save.mastery = save.mastery && typeof save.mastery === "object" ? save.mastery : {};
save.dex = save.dex && typeof save.dex === "object" ? save.dex : {};
if (typeof save.overcomeCount !== "number" || !(save.overcomeCount >= 0)) save.overcomeCount = 0;
// 相棒ナビアン（旧セーブにはない項目。未選択でも壊れず、入口で選べる）
save.partners = save.partners && typeof save.partners === "object" && !Array.isArray(save.partners) ? save.partners : {};
// 相棒のキーは系統の通常ID。ボスは進化系統がないので、ボス自身のIDで持つ
function isPartnerKey(id) { return !!EVOLUTION[id] || !!(MONSTER_BY_ID[id] && MONSTER_BY_ID[id].set === "boss"); }
for (const id of Object.keys(save.partners)) {
  if (!isPartnerKey(id)) { delete save.partners[id]; continue; }
  const p = save.partners[id] || {};
  save.partners[id] = { bond: Math.max(0, Number(p.bond) || 0), stage: Math.max(0, Math.min(2, Number(p.stage) || 0)) };
}
if (!isPartnerKey(save.partnerId)) save.partnerId = null;

const LEVEL_CAP = 20;
const xpStart = L => 25 * L * (L - 1);
function levelOf(xp) { let L = 1; while (L < LEVEL_CAP && xp >= xpStart(L + 1)) L++; return L; }
function levelInfo(xp) { const level = levelOf(xp); return { level, start: xpStart(level), next: level >= LEVEL_CAP ? null : xpStart(level + 1), maxHp: 100 + (level - 1) * 10 }; }
function xpRateFor(unitLevel) { const tier = Math.ceil(levelOf(save.xp) / 4); const d = tier - unitLevel; return d <= 0 ? 1 : d === 1 ? 0.5 : 0; }
function xpRateNote(unitLevel) { const r = xpRateFor(unitLevel); return r === 1 ? "" : "<small class=\"unit-record unit-xp\">" + (r === 0 ? "経験値は入らないよ" : "経験値は半分だよ") + "</small>"; }
function updateQuestButtons() {
  const pendingUnits = [...new Set(save.mistakes.map(m => m.unitId))].filter(id => UNIT_BY_ID[id]);
  $("training-count").textContent = pendingUnits.length ? pendingUnits.length + "単元・" + save.mistakes.length + "問が練習待ち" : "まちがえた問題はまだないよ";
  const registered = Object.keys(save.dex || {}).length;
  $("dex-count").textContent = registered ? "登録 " + registered + " / " + MONSTER_LIST.length + " 体" : "たおしたナビアンが登録されるよ";
}
function persist() {
  localStorage.setItem("keisanBattleSave", JSON.stringify(save));
  $("level").textContent = levelOf(save.xp);
  $("xp").textContent = save.xp;
  $("wins").textContent = save.wins;
  const info = levelInfo(save.xp);
  $("hero-level").textContent = info.level;
  $("hero-xp").textContent = save.xp;
  $("hero-wins").textContent = save.wins;
  $("hero-xpbar").style.width = (info.next ? Math.min(100, Math.round((save.xp - info.start) / (info.next - info.start) * 100)) : 100) + "%";
  updateQuestButtons();
}
// 敵HPは「10問・相棒が通常のすがた」のときの基準。倒したらクリアで、問題数は目安。
// 設定問題数に比例させ、相棒が進化しているほど敵も強くして、
// ふつうに解いて設定問題数の前後で倒せるようにする（シミュレーションで調整済み）。
const ENEMY_HP = { zako: 125, evo: 145, last: 165, boss: 185 };
const PARTNER_STAGE_HP_FACTOR = [1, 1.3, 1.6];
// ===== 相棒ナビアン（きずな経験値で進化する） =====
const EVO_BOND = [30, 100]; // 通常→エボル 30、累計100でラスエボ
function partnerState() {
  if (!save.partnerId || !isPartnerKey(save.partnerId)) return null;
  if (!save.partners[save.partnerId]) save.partners[save.partnerId] = { bond: 0, stage: 0 };
  return save.partners[save.partnerId];
}
function partnerInfo() {
  const st = partnerState();
  if (!st) return null;
  // ボスは進化しない代わりに、ラスエボと同じ強さ（こうげき4）で戦う。きずなはたまる
  const isBoss = !EVOLUTION[save.partnerId];
  const stage = isBoss ? 2 : st.stage;
  const form = partnerForm(save.partnerId, stage);
  return { baseId: save.partnerId, bond: st.bond, stage, isBoss, form, attr: attributeOf(save.partnerId),
    stageLabel: isBoss ? "ボス" : STAGE_LABELS[stage],
    attack: STAGE_ATTACK[stage], nextBond: !isBoss && stage < 2 ? EVO_BOND[stage] : null,
    canEvolve: !isBoss && stage < 2 && st.bond >= EVO_BOND[stage] };
}
// 図鑑から相棒にする。進化形・ラスエボの姿で登録済みなら、その段階から始める。
// きずなは系統で共有し、前の相棒のきずなも消えない
function setPartnerFromDex(m) {
  if (!m || !(save.dex[m.id] > 0)) return false;
  if (m.set === "boss") {
    save.partnerId = m.id;
    if (!save.partners[m.id]) save.partners[m.id] = { bond: 0, stage: 2 };
  } else {
    const base = baseIdOf(m.id);
    const formStage = m.set === "last" ? 2 : m.set === "evo" ? 1 : 0;
    if (!save.partners[base]) save.partners[base] = { bond: 0, stage: 0 };
    save.partners[base].stage = Math.max(save.partners[base].stage, formStage);
    save.partnerId = base;
  }
  persist(); playSound("correct");
  return true;
}
function isCurrentPartnerForm(m) {
  return save.partnerId === m.id;
}
function attrChip(attr) {
  if (!attr || !ATTRIBUTES[attr]) return "";
  const a = ATTRIBUTES[attr];
  const darkText = attr === "wind" || attr === "light";
  return '<span class="attr-chip" style="background:' + a.color + ';color:' + (darkText ? "#5b4a1e" : "#fff") + '">' + a.label + "</span>";
}
function addBond(amount) {
  const st = partnerState();
  if (!st || !(amount > 0)) return 0;
  st.bond += amount;
  return amount;
}
function evolvePartner() {
  const info = partnerInfo();
  if (!info || !info.canEvolve) return;
  const st = partnerState();
  st.stage += 1;
  persist();
  playSound("levelup");
  renderPartnerPanel();
  renderBondInfo(0);
  if (window.EduEffects) { try { window.EduEffects.confetti($("partner-panel"), 30); } catch (e) {} }
}
function partnerCandidates() {
  // 属性ごとに3体ずつ、合計18体を提示する（117体全部だと迷うため）。
  // 各属性の先頭2体と最後の1体で、新しく加わったナビアンも候補に入る
  const byAttr = {};
  MONSTER_LIST.filter(m => m.set === "zako").forEach(m => {
    const a = attributeOf(m.id);
    (byAttr[a] = byAttr[a] || []).push(m);
  });
  return Object.keys(ATTRIBUTES).flatMap(a => { const list = byAttr[a] || []; return [...list.slice(0, 2), list[list.length - 1]].filter((m, i, arr) => m && arr.indexOf(m) === i); });
}
let partnerPicking = false;
function renderPartnerPanel() {
  const panel = $("partner-panel");
  if (!panel) return;
  const info = partnerInfo();
  if (!info || partnerPicking) {
    const cands = partnerCandidates();
    panel.innerHTML = '<div class="partner-head"><b>🤝 相棒ナビアンを選ぼう</b><span>計算と特訓で「きずな」がたまって、エボル→ラスエボへ進化するよ。あとから替えられるよ。</span></div>'
      + '<div class="partner-cands">' + cands.map(m =>
        '<button type="button" class="partner-cand" data-partner="' + m.id + '"><img loading="lazy" decoding="async" src="' + m.img + '" alt=""><b>' + m.name + "</b>" + attrChip(attributeOf(m.id)) + "</button>").join("") + "</div>"
      + '<div class="partner-pick-actions"><button type="button" class="plain" id="partner-pick-dex">📖 図鑑で登録した子から選ぶ</button>'
      + (info ? '<button type="button" class="plain" id="partner-pick-cancel">← 相棒にもどる</button>' : "") + "</div>";
    panel.querySelectorAll("[data-partner]").forEach(b => {
      b.onclick = () => {
        save.partnerId = b.dataset.partner;
        if (!save.partners[save.partnerId]) save.partners[save.partnerId] = { bond: 0, stage: 0 };
        partnerPicking = false;
        persist(); playSound("correct"); renderPartnerPanel();
      };
    });
    const cancel = $("partner-pick-cancel");
    if (cancel) cancel.onclick = () => { partnerPicking = false; renderPartnerPanel(); };
    $("partner-pick-dex").onclick = openDex;
    return;
  }
  const pct = info.nextBond ? Math.min(100, Math.round(info.bond / info.nextBond * 100)) : 100;
  const nextText = info.isBoss ? "ボスといっしょに戦うよ！" : info.stage >= 2 ? "ラスエボになったよ！" : info.canEvolve ? "進化できるよ！" : "つぎの進化まで あと " + (info.nextBond - info.bond);
  panel.innerHTML = '<div class="partner-card">'
    + '<img class="partner-img" loading="lazy" decoding="async" src="' + info.form.img + '" alt="">'
    + '<div class="partner-main"><div class="partner-name"><b>相棒 ' + info.form.name + "</b>" + attrChip(info.attr)
    + '<span class="partner-stage">' + info.stageLabel + "・こうげき " + info.attack + "</span></div>"
    + '<div class="bond-bar"><i style="width:' + pct + '%"></i></div>'
    + "<small>きずな " + info.bond + (info.nextBond ? " / " + info.nextBond : "") + "　" + nextText + "</small></div>"
    + (info.canEvolve ? '<button type="button" id="partner-evolve" class="partner-evolve">✨ 進化する！</button>' : "")
    + '<span class="partner-actions"><button type="button" id="partner-change" class="plain">相棒を替える</button>'
    + '<button type="button" id="partner-dex" class="plain">📖 図鑑から替える</button></span></div>';
  const ev = $("partner-evolve");
  if (ev) ev.onclick = evolvePartner;
  $("partner-change").onclick = () => { partnerPicking = true; renderPartnerPanel(); };
  $("partner-dex").onclick = openDex;
}
function renderBondInfo(gained) {
  const box = $("bond-info");
  const info = partnerInfo();
  if (!box) return;
  if (!info) { box.classList.add("hidden"); box.innerHTML = ""; return; }
  box.classList.remove("hidden");
  box.innerHTML = '<img decoding="async" src="' + info.form.img + '" alt=""><span>相棒 <b>' + info.form.name + "</b>（" + info.stageLabel + "）"
    + (gained > 0 ? "　きずな +" + gained : "") + "　きずな " + info.bond
    + (info.nextBond ? " / " + info.nextBond : "") + "</span>"
    + (info.canEvolve ? '<button type="button" id="result-evolve" class="partner-evolve">✨ 進化する！</button>' : "");
  const ev = $("result-evolve");
  if (ev) ev.onclick = evolvePartner;
}

// ===== バッジ（努力・達成型のみ） =====
// 初回正答率の集計。firstTryCorrect/maxRounds のあるセッションはそれを使い、
// 旧セッションは従来の correct/answered で代用する（表示を壊さないため）
function firstTryTotals(sessions) {
  let first = 0, total = 0;
  (sessions || []).forEach(x => {
    const rounds = Number.isFinite(x.attemptedRounds) ? x.attemptedRounds : x.maxRounds;
    if (Number.isFinite(x.firstTryCorrect) && Number.isFinite(rounds) && rounds > 0) {
      first += x.firstTryCorrect; total += rounds;
    } else if (Number.isFinite(x.correct) && Number.isFinite(x.answered) && x.answered > 0) {
      first += x.correct; total += x.answered;
    }
  });
  return { first, total, rate: total ? Math.round(first / total * 100) : null };
}
function clearedUnitCount() {
  return new Set((save.sessions || []).filter(x => x.mode === "battle" && x.win).map(x => x.unitId)).size;
}
function badgeList() {
  const info = partnerInfo();
  const stage = info && !info.isBoss ? info.stage : 0;
  const dexN = Object.keys(save.dex || {}).length;
  const cleared = clearedUnitCount();
  const overcome = save.overcomeCount || 0;
  return [
    { icon: "🤝", name: "相棒と出会った", desc: "相棒ナビアンを選ぶ", got: !!info },
    { icon: "🌱", name: "相棒エボル", desc: "相棒がエボルに進化する", got: stage >= 1 },
    { icon: "🌟", name: "相棒ラスエボ", desc: "相棒がラスエボに進化する", got: stage >= 2 },
    { icon: "✦", name: "克服10問", desc: "特訓で10問克服する（いま " + overcome + "問）", got: overcome >= 10 },
    { icon: "✦", name: "克服30問", desc: "特訓で30問克服する（いま " + overcome + "問）", got: overcome >= 30 },
    { icon: "✦", name: "克服50問", desc: "特訓で50問克服する（いま " + overcome + "問）", got: overcome >= 50 },
    { icon: "🗺", name: "単元クリア10", desc: "10単元クリアする（いま " + cleared + "単元）", got: cleared >= 10 },
    { icon: "🗺", name: "単元クリア30", desc: "30単元クリアする（いま " + cleared + "単元）", got: cleared >= 30 },
    { icon: "👑", name: "全58単元クリア", desc: "58単元すべてクリアする（いま " + cleared + "単元）", got: cleared >= 58 },
    { icon: "📖", name: "図鑑50体", desc: "図鑑に50体登録する（いま " + dexN + "体）", got: dexN >= 50 },
    { icon: "📖", name: "図鑑150体", desc: "図鑑に150体登録する（いま " + dexN + "体）", got: dexN >= 150 },
    { icon: "🏆", name: "図鑑" + MONSTER_LIST.length + "体", desc: "図鑑を全部集める（いま " + dexN + "体）", got: dexN >= MONSTER_LIST.length }
  ];
}
function renderRecord() {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const todaySessions = (save.sessions || []).filter(x => x.at >= today.getTime());
  const todayCorrect = todaySessions.reduce((n, x) => n + (x.correct || 0), 0);
  const badges = badgeList();
  const got = badges.filter(b => b.got).length;
  const info = partnerInfo();
  $("record-progress").textContent = "バッジ " + got + " / " + badges.length;
  $("record-body").innerHTML =
    '<div class="record-stats">'
    + "<div><b>" + todaySessions.length + "</b><small>今日の挑戦（回）</small></div>"
    + "<div><b>" + todayCorrect + "</b><small>今日の正解（問）</small></div>"
    + "<div><b>" + (save.overcomeCount || 0) + "</b><small>克服した問題</small></div>"
    + "<div><b>" + clearedUnitCount() + " / 58</b><small>クリアした単元</small></div>"
    + "<div><b>" + Object.keys(save.dex || {}).length + " / " + MONSTER_LIST.length + "</b><small>図鑑の登録</small></div>"
    + (firstTryTotals(save.sessions).rate !== null ? "<div><b>" + firstTryTotals(save.sessions).rate + "%</b><small>初回正答率（はじめに正解）</small></div>" : "")
    + "</div>"
    + (info
      ? '<div class="partner-card"><img class="partner-img" loading="lazy" decoding="async" src="' + info.form.img + '" alt=""><div class="partner-main"><div class="partner-name"><b>相棒 ' + info.form.name + "</b>" + attrChip(info.attr)
        + '<span class="partner-stage">' + info.stageLabel + "・こうげき " + info.attack + "</span></div>"
        + "<small>きずな " + info.bond + (info.nextBond ? " / " + info.nextBond + "　つぎの進化まで あと " + Math.max(0, info.nextBond - info.bond) : info.isBoss ? "　ボスといっしょに戦うよ！" : "　ラスエボになったよ！") + "</small></div></div>"
      : '<p class="record-note">相棒ナビアンはまだ選んでいないよ。クエスト選択で選べるよ。</p>')
    + '<h3 class="record-title">バッジ</h3><div class="badge-grid">'
    + badges.map(b => '<div class="badge-cell' + (b.got ? " got" : "") + '"><span class="badge-icon">' + b.icon + "</span><b>" + b.name + "</b><small>" + b.desc + "</small></div>").join("")
    + "</div>";
  const rc = $("record-count");
  if (rc) rc.textContent = "今日 " + todaySessions.length + "回挑戦 ・ バッジ " + got + " / " + badges.length;
}

function pickEnemy(level) {
  let pool;
  if (level <= 2) pool = MONSTER_LIST.filter(m => m.set === "zako");
  else if (level === 3) pool = MONSTER_LIST.filter(m => m.set === "zako" || m.set === "evo");
  else if (level === 4) pool = MONSTER_LIST.filter(m => m.set === "evo" || m.set === "last" || (m.set === "boss" && Math.random() < 0.5));
  else pool = MONSTER_LIST.filter(m => m.set === "last" || m.set === "boss" || m.set === "evo");
  const m = pool[Math.floor(Math.random() * pool.length)];
  return Object.assign({}, m, { hp: ENEMY_HP[m.set] || 90, attr: attributeOf(m.id) });
}
function unitCleared(id) { return (save.sessions || []).some(x => x.mode === "battle" && x.unitId === id && x.win); }
function recommendedUnitId(opKey) {
  const units = OPERATIONS[opKey].units.filter(u => u.generator !== "future");
  for (const u of units) { if (!unitCleared(u.id)) return u.id; }
  return null;
}
function storeMistake(m) {
  const existing = save.mistakes.find(x => x.unitId === m.unitId && x.display === m.display);
  if (existing) { existing.count = (existing.count || 1) + 1; existing.at = Date.now(); }
  else {
    save.mistakes.push({ ...m, at: Date.now(), count: 1 });
    if (m.type) { save.typeStats = save.typeStats || {}; save.typeStats[m.type] = (save.typeStats[m.type] || 0) + 1; }
  }
}
function showLevelResult(beforeLevel) {
  const info = levelInfo(save.xp);
  if (info.level > beforeLevel) {
    $("levelinfo").textContent = "🎉 レベルアップ！ レベル" + info.level + " になったよ。つぎのバトルから HP が " + info.maxHp + " になるよ！";
    $("levelinfo").classList.remove("hidden");
    return true;
  }
  $("levelinfo").classList.add("hidden");
  return false;
}

// ===== 音（sounds-recipe- のレシピを動的 import） =====
let soundList = [];
try {
  ({ soundList } = await import("https://tt-sensei.github.io/sounds-recipe-/sounds.js"));
} catch (e) { soundList = []; }
let audioCtx = null;
function playSound(id) {
  if (!settings.sound || !Array.isArray(soundList)) return;
  const recipe = soundList.find(item => item.id === id);
  if (!recipe) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    recipe.play(audioCtx, 0.72);
  } catch (e) {}
}
function updateSoundToggle() { $("sound-toggle").textContent = settings.sound ? "🔊 音 ON" : "🔇 音 OFF"; }
function updateFuriToggle() { $("furi-toggle").textContent = settings.furigana ? "あ ふりがな ON" : "あ ふりがな OFF"; }

// ===== 入口 =====
function updateSummary() {
  const text = UNIT_BY_ID[state.unit].title + " ・ " + settings.count + "問くらい ・ " + DIFF_LABELS[settings.difficulty] + " ・ " + CHARACTERS[state.char].name;
  $("summary").textContent = text;
  const dockSummary = $("dock-summary");
  if (dockSummary) dockSummary.textContent = text;
}
function renderOps() {
  const wrap = $("ops");
  wrap.innerHTML = "";
  Object.entries(OPERATIONS).forEach(([key, group]) => {
    const b = document.createElement("button");
    b.type = "button";
    const meta = OPS_META[key] || { symbol: "?", color: "#8a97a5" };
    b.className = "op" + (key === state.op ? " active" : "");
    b.style.setProperty("--opc", meta.color);
    b.innerHTML = "<span class=\"op-sym\"></span><span></span>";
    b.querySelector(".op-sym").textContent = meta.symbol;
    b.querySelector("span:last-child").textContent = group.label;
    b.onclick = () => {
      playSound("click");
      state.op = key;
      state.unit = OPERATIONS[key].units.find(u => u.generator !== "future").id;
      saveLast(); renderOps(); renderUnits();
    };
    wrap.append(b);
  });
}
function renderUnits() {
  const group = OPERATIONS[state.op];
  $("unit-title").textContent = group.label + "の単元";
  $("unit-desc").textContent = group.description;
  $("unit-count").textContent = group.units.length + " UNITS";
  const wrap = $("units");
  wrap.innerHTML = "";
  const meta = OPS_META[state.op] || { symbol: "?", color: "#8a97a5" };
  wrap.style.setProperty("--opc", meta.color);
  document.querySelector(".unit-block").style.setProperty("--opc", meta.color);
  const recId = recommendedUnitId(state.op);
  group.units.forEach(u => {
    const b = document.createElement("button");
    b.type = "button";
    const records = save.sessions.filter(x => x.mode === "battle" && x.unitId === u.id);
    const rate = firstTryTotals(records).rate ?? 0;
    const cleared = records.some(x => x.win);
    b.className = "unit" + (u.id === state.unit ? " selected" : "");
    b.setAttribute("aria-pressed", String(u.id === state.unit));
    b.disabled = u.generator === "future";
    b.innerHTML = "<span class=\"unit-sym\"></span><span class=\"unit-texts\"><b>" + (u.id === recId ? "⭐ つぎはこれ！ " : "") + u.title + "</b><small>" + u.detail + " · " + u.grade.map(g => "小" + g).join("・") + "</small><small>" + (records.length ? ("挑戦 " + records.length + "回 · 初回正答率 " + rate + "%" + (cleared ? " · ✓ クリア" : "")) : "まだ挑戦していないよ") + "</small>" + xpRateNote(u.level) + "</span>" + (cleared ? "<span class=\"unit-stamp\">★ クリア！</span>" : "");
    const symEl = b.querySelector(".unit-sym");
    symEl.textContent = meta.symbol;
    if (meta.symbol.length > 1) symEl.style.fontSize = "30px";
    b.onclick = () => {
      state.unit = u.id; saveLast(); playSound("click"); renderUnits();
      const sel = wrap.querySelector(".unit.selected");
      if (sel) { sel.classList.remove("pick"); void sel.offsetWidth; sel.classList.add("pick"); }
    };
    wrap.append(b);
  });
  updateSummary();
}
function renderChars() {
  const wrap = $("characters");
  wrap.innerHTML = "";
  Object.entries(CHARACTERS).forEach(([id, c]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "char" + (id === state.char ? " selected" : "");
    b.innerHTML = "<img loading=\"lazy\" decoding=\"async\" alt=\"\"><b></b><small></small>";
    b.querySelector("img").src = c.img;
    b.querySelector("b").textContent = c.name;
    b.querySelector("small").textContent = TRAITS[id] || "";
    b.onclick = () => { state.char = id; saveLast(); playSound("click"); renderChars(); updateSummary(); };
    wrap.append(b);
  });
}
function renderSegs() {
  document.querySelectorAll(".count-btn").forEach(b => {
    b.classList.toggle("selected", Number(b.dataset.count) === settings.count);
    b.onclick = () => { settings.count = Number(b.dataset.count); saveSettings(); renderSegs(); updateSummary(); };
  });
  document.querySelectorAll(".diff-btn").forEach(b => {
    b.classList.toggle("selected", b.dataset.diff === settings.difficulty);
    b.onclick = () => { settings.difficulty = b.dataset.diff; saveSettings(); renderSegs(); updateSummary(); };
  });
}

// ===== 画面切り替え =====
function screen(id) {
  ["home", "battle", "result", "dex", "record"].forEach(x => $(x).classList.toggle("hidden", x !== id));
  $("app-header").classList.toggle("hidden", id === "battle");
  // 入口と図鑑はページ全体がスクロールする（バトル・結果は固定レイアウト）
  document.body.classList.toggle("on-home", id === "home" || id === "dex" || id === "record");
  window.scrollTo(0, 0);
  if (id === "home") { renderPartnerPanel(); renderUnits(); renderChars(); updateQuestButtons(); }
}
function goHome() {
  if (state.battle) state.battle.stop();
  state.battle = null;
  state.training = null;
  state.mode = "battle";
  $("b-main").classList.remove("training");
  $("battle").classList.remove("is-empty");
  $("training-empty").classList.add("hidden");
  $("retry").textContent = "もう一度挑戦 ↻";
  screen("home");
}

// ===== 答え入力（2欄仕様：あまり・分数・比） =====
function isPair(q) { return !!(q && (q.answerFormat === "remainder" || q.answerFormat === "pair")); }
function isFraction(q) { return !!(q && q.answerFormat === "pair" && q.pairLabels && q.pairLabels[0] === "ぶんし"); }
function pairLabels(q) { if (q && q.answerFormat === "pair" && q.pairLabels) return q.pairLabels; return ["しょう", "あまり"]; }
function pairPrompt(q) { return q && q.answerFormat === "pair" ? (q.pairLabels ? q.pairLabels[1] : "ふたつめ") + "も入力してね" : "あまりも入力してね"; }
function setActiveField(n) {
  state.activeField = n;
  $("answer").classList.toggle("active", n === 1);
  $("answer2").classList.toggle("active", n === 2);
}
function setupAnswerFields(q) {
  state.answer = ""; state.answer2 = "";
  $("answer").textContent = "?"; $("answer2").textContent = "?";
  const rem = isPair(q);
  $("remainder-part").classList.toggle("hidden", !rem);
  $("quotient-label").classList.toggle("hidden", !rem);
  if (rem) { const labels = pairLabels(q); $("quotient-label").textContent = labels[0]; $("remainder-label").textContent = labels[1]; }
  // 分数は「分子（上）・分数線・分母（下）」の縦積み表示にする。初期選択は分子（欄1）
  const frac = isFraction(q);
  $("answer-row").classList.toggle("fraction", frac);
  $("frac-bar").classList.toggle("hidden", !frac);
  setActiveField(1);
}
function fieldValue() { return state.activeField === 2 ? state.answer2 : state.answer; }
function setFieldValue(v) {
  if (state.activeField === 2) { state.answer2 = v; $("answer2").textContent = v || "?"; }
  else { state.answer = v; $("answer").textContent = v || "?"; }
}

// ===== 演出 =====
let poseTimer = null;
function showPose(kind, ms) {
  const img = $("player-img");
  const src = poseImg(state.char, kind);
  if (!src) return;
  img.src = src;
  if (poseTimer) clearTimeout(poseTimer);
  poseTimer = setTimeout(() => { img.src = CHARACTERS[state.char].img; }, ms || 700);
}
function spawnDamage(target, amount) {
  const layer = $("fx-layer");
  const fig = $(target === "enemy" ? "enemy-img" : "player-img");
  if (!layer || !fig) return;
  const lr = layer.getBoundingClientRect(), r = fig.getBoundingClientRect();
  if (!r.width) return;
  const el = document.createElement("span");
  el.className = "dmg-pop " + (target === "enemy" ? "dmg-enemy" : "dmg-player");
  el.textContent = "-" + amount;
  el.style.left = (r.left - lr.left + r.width * (0.35 + Math.random() * 0.3)) + "px";
  el.style.top = (r.top - lr.top + r.height * 0.16) + "px";
  layer.append(el);
  setTimeout(() => el.remove(), 950);
}
// ===== 分数の縦積み表示（問題文・解説などの "n/d" 表記を本物の分数の形にする） =====
// 分数を表す "n/d" は question-generator の fracText だけが作る表記で、
// わり算（÷）・比（:）・小数（.）とは重ならないため、この変換で誤変換は起きない。
// 数字だけの要素になるので、ふりがな処理（漢字のあるテキストだけが対象）とも競合しない。
function fillRichText(el, text) {
  const re = /(\d+)\/(\d+)/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) el.append(document.createTextNode(text.slice(last, m.index)));
    const f = document.createElement("span");
    f.className = "frac";
    const num = document.createElement("span"); num.className = "frac-num"; num.textContent = m[1];
    const sep = document.createElement("span"); sep.className = "frac-sep"; sep.textContent = "/";
    const den = document.createElement("span"); den.className = "frac-den"; den.textContent = m[2];
    f.append(num, sep, den);
    el.append(f);
    last = m.index + m[0].length;
  }
  if (last < text.length) el.append(document.createTextNode(text.slice(last)));
}
function setRichText(el, text) {
  // #question は flex なので、内側を1要素にまとめて折り返しの挙動を従来のテキスト表示とそろえる
  el.textContent = "";
  const wrap = document.createElement("span");
  fillRichText(wrap, text);
  el.append(wrap);
}

function feedback(text) { $("feedback").textContent = text; }
function bump(el) { el.classList.remove("hit"); void el.offsetWidth; el.classList.add("hit"); setTimeout(() => el.classList.remove("hit"), 350); }
function animImg(img, cls, ms) { img.classList.remove(cls); void img.offsetWidth; img.classList.add(cls); setTimeout(() => img.classList.remove(cls), ms || 420); }
function shakeQuestion() {
  const card = document.querySelector(".col-center");
  card.classList.remove("question-card-shake"); void card.offsetWidth; card.classList.add("question-card-shake");
  setTimeout(() => card.classList.remove("question-card-shake"), 260);
}

// 同じセッションの中で同じ問題が重ならないよう、表示文字列を覚えて生成し直す
function generateUnique(unit, seen) {
  let q = generateQuestion(unit);
  for (let i = 0; i < 50 && seen.has(q.display); i++) q = generateQuestion(unit);
  seen.add(q.display);
  return q;
}

// ===== バトル進行（Battle クラスは js/game/battle.js） =====
function render(event) {
  const b = event.battle;
  $("round").textContent = "正解 " + b.correct + "問（目安 " + b.maxRounds + "問）";
  $("php").style.width = (b.playerHp / b.playerMaxHp * 100) + "%";
  $("ehp").style.width = (b.enemyHp / b.enemyMaxHp * 100) + "%";
  $("phptext").textContent = "HP " + b.playerHp + " / " + b.playerMaxHp;
  $("ehptext").textContent = "HP " + b.enemyHp + " / " + b.enemyMaxHp;
  $("combo").textContent = "🔥 COMBO " + b.combo;
  $("progressbar").style.width = Math.min(100, b.correct / b.maxRounds * 100) + "%";
  $("attack-bar").style.width = b.attackProgress + "%";
  $("attack-time").textContent = "あと " + b.attackRemaining + " 秒";
  $("attack-clock").classList.toggle("urgent", b.attackRemaining <= 4);
  $("specialbar").style.width = b.special + "%";
  const specialGain = b.specialGain || 25;
  $("specialtext").textContent = b.special >= 100 ? "必殺技ゲージ MAX！" : "あと" + Math.ceil((100 - b.special) / specialGain) + "回正解で必殺技！";
  $("special-use").disabled = b.special < 100 || state.battle.finished || b.enemyHp <= 0;
  $("attack-clock").classList.toggle("hidden", b.playerHp <= 0 || b.enemyHp <= 0);
  if (event.type === "question-needed") {
    if (!state.seenDisplays) state.seenDisplays = new Set();
    state.battle.setQuestion(generateUnique(UNIT_BY_ID[state.unit], state.seenDisplays));
    return;
  }
  if (event.type === "question") {
    setRichText($("question"), b.question.display + " = ?");
    setupAnswerFields(b.question);
    clearCanvas();
    return;
  }
  if (event.type === "correct" || event.type === "special") {
    playSound(event.type === "special" ? "sparkle" : "correct");
    showPose(event.type === "special" ? "special" : "attack", event.type === "special" ? 900 : 650);
    if (event.damage) spawnDamage("enemy", event.damage);
    animImg($("player-img"), "attacking-r");
    // 相棒もいっしょに攻撃する
    const pimg = $("partner-img");
    if (pimg && !pimg.classList.contains("hidden")) animImg(pimg, event.type === "special" ? "partner-attacking-big" : "partner-attacking", event.type === "special" ? 700 : 500);
    animImg($("enemy-img"), "damaged");
    bump($("enemy-col"));
  }
  if (event.type === "cpu") {
    playSound("drop");
    showPose("damage", 650);
    if (event.damage) spawnDamage("player", event.damage);
    animImg($("enemy-img"), "attacking-l");
    animImg($("player-img"), "damaged");
    const pimg2 = $("partner-img");
    if (pimg2 && !pimg2.classList.contains("hidden")) animImg(pimg2, "damaged");
    bump($("player-col"));
  }
  if (event.type === "wrong") {
    playSound("wrong");
    const latest = b.mistakes[b.mistakes.length - 1];
    if (latest) { storeMistake(latest); persist(); }
    shakeQuestion();
    // 2回目以降の間違いは小ダメージ。敵の攻撃と同じ演出で分かるようにする
    if (event.damage) {
      showPose("damage", 650);
      spawnDamage("player", event.damage);
      animImg($("player-img"), "damaged");
      const pimg3 = $("partner-img");
      if (pimg3 && !pimg3.classList.contains("hidden")) animImg(pimg3, "damaged");
      bump($("player-col"));
    }
  }
}

function finish(r) {
  const beforeLevel = levelOf(save.xp);
  const firstClear = r.win && !unitCleared(r.unitId);
  // きずな: 正解1ずつ＋クリア5＋初クリア5。易しい単元の周回では伸びを小さくする
  const bondFactor = state.xpRate === 0 ? 0.3 : state.xpRate === 0.5 ? 0.6 : 1;
  const bondGained = addBond(Math.round((r.correct + (r.win ? 5 : 0) + (firstClear ? 5 : 0)) * bondFactor));
  if (r.win && state.currentEnemy) { const id = state.currentEnemy.id; save.dex[id] = (save.dex[id] || 0) + 1; }
  save.xp += r.xp;
  if (r.win) save.wins++;
  save.sessions.push({ mode: "battle", unitId: r.unitId, win: r.win, gameOver: !!r.gameOver, correct: r.correct, answered: r.answered, firstTryCorrect: r.firstTryCorrect, maxRounds: r.maxRounds, attemptedRounds: r.attemptedRounds, accuracy: r.accuracy, duration: r.duration, at: Date.now() });
  persist();
  $("resulticon").textContent = r.win ? "🏆" : "💪";
  $("resulttitle").textContent = r.win ? "クエストクリア！" : r.gameOver ? "ゲームオーバー" : "もう少し！";
  $("resultmessage").textContent = r.win
    ? (state.currentEnemy ? ("「" + state.currentEnemy.name + "」をたおした！ 図鑑に登録したよ（" + (save.dex[state.currentEnemy.id] || 1) + "回目）。") : "ナビアンをたおした！計算の力がアップしたね。")
    : r.gameOver
      ? "HPが0になっちゃった。でも、ここまでよくがんばったね。間違えた問題は特訓で練習できるよ。"
      : "最後までよく挑戦したね。特訓して再挑戦しよう！";
  if (state.xpRate === 0) $("resultmessage").textContent += " この単元はもう身についているので、経験値は入らないよ。もっと上の単元に挑戦しよう！";
  else if (state.xpRate === 0.5) $("resultmessage").textContent += " この単元はレベルより易しいので、経験値は半分だよ。";
  const leveled = showLevelResult(beforeLevel);
  renderBondInfo(bondGained);
  $("correct").textContent = r.correct + "/" + (Number.isFinite(r.attemptedRounds) ? r.attemptedRounds : r.maxRounds);
  $("accuracy").textContent = r.accuracy + "%";
  $("earned").textContent = "+" + r.xp;
  $("bestcombo").textContent = r.bestCombo;
  $("mistakes-title").textContent = "もう一度練習したい問題";
  $("mistakes").classList.toggle("hidden", !r.mistakes.length);
  $("mistakelist").innerHTML = "";
  r.mistakes.forEach(m => {
    const d = document.createElement("div");
    d.className = "mistake-item";
    const s = document.createElement("span");
    fillRichText(s, m.display + " = " + (m.answerText || m.answer));
    d.append(s);
    if (m.explanation) { const ex = document.createElement("small"); fillRichText(ex, m.explanation); d.append(ex); }
    if (m.type && MISTAKE_TYPE_LABELS[m.type]) { const tp = document.createElement("small"); tp.className = "mistake-type"; tp.textContent = "考えられるミス：" + MISTAKE_TYPE_LABELS[m.type] + "かも"; d.append(tp); }
    $("mistakelist").append(d);
  });
  const nextBtn = $("next-unit");
  if (r.win) {
    const opKey = Object.keys(OPERATIONS).find(k => OPERATIONS[k].units.some(u => u.id === r.unitId));
    const units = opKey ? OPERATIONS[opKey].units.filter(u => u.generator !== "future") : [];
    const idx = units.findIndex(u => u.id === r.unitId);
    const next = idx >= 0 ? units[idx + 1] : null;
    if (next) {
      nextBtn.textContent = "つぎの単元「" + next.title + "」へ →";
      nextBtn.classList.remove("hidden");
      nextBtn.onclick = () => { state.op = opKey; state.unit = next.id; saveLast(); renderOps(); screen("home"); };
    } else nextBtn.classList.add("hidden");
  } else nextBtn.classList.add("hidden");
  const trainingBtn = $("result-training");
  if (save.mistakes.length) {
    trainingBtn.classList.remove("hidden");
    trainingBtn.onclick = () => startTraining(save.mistakes.some(m => m.unitId === r.unitId) ? [r.unitId] : undefined);
  } else trainingBtn.classList.add("hidden");
  playSound(r.win ? "clear" : "gameover");
  if (leveled) setTimeout(() => playSound("levelup"), 500);
  const show = () => {
    screen("result");
    if (r.win && window.EduEffects) {
      try { window.EduEffects.confetti($("result-card"), 26); } catch (e) {}
    }
  };
  if (r.win) { $("enemy-img").classList.add("defeated"); setTimeout(show, 950); }
  else if (r.gameOver) setTimeout(show, 950);
  else show();
}

function start() {
  state.seenDisplays = new Set();
  state.mode = "battle";
  state.training = null;
  state.battle = null;
  $("b-main").classList.remove("training");
  $("battle").classList.remove("is-empty");
  $("training-empty").classList.add("hidden");
  $("retry").textContent = "もう一度挑戦 ↻";
  const unit = UNIT_BY_ID[state.unit];
  state.xpRate = xpRateFor(unit.level);
  const enemy = pickEnemy(unit.level);
  state.currentEnemy = enemy;
  $("enemy-img").classList.remove("defeated");
  $("player-img").src = CHARACTERS[state.char].img;
  ["attack", "damage", "special"].forEach(k => { const pre = new Image(); pre.src = poseImg(state.char, k); });
  $("player-name").textContent = CHARACTERS[state.char].name;
  $("player-level").textContent = "レベル " + levelOf(save.xp);
  $("enemy-img").src = enemy.img;
  $("enemy-name").textContent = enemy.name;
  const pInfo = partnerInfo();
  const strong = !!(pInfo && isStrongAgainst(pInfo.attr, enemy.attr));
  $("enemy-kind").innerHTML = (enemy.set === "boss" ? "ボスナビアン" : enemy.set === "last" ? "ラスエボ" : enemy.set === "evo" ? "エボル" : "ナビアン")
    + " " + attrChip(enemy.attr) + (strong ? ' <b class="strong-note">相棒の属性が強い！</b>' : "");
  const partnerImg = $("partner-img");
  if (pInfo && pInfo.form) { partnerImg.src = pInfo.form.img; partnerImg.classList.remove("hidden"); }
  else { partnerImg.removeAttribute("src"); partnerImg.classList.add("hidden"); }
  $("partner-line").innerHTML = pInfo
    ? '<img decoding="async" src="' + pInfo.form.img + '" alt=""><span>相棒 ' + pInfo.form.name + " " + attrChip(pInfo.attr) + "<br>" + pInfo.stageLabel + "・こうげき " + pInfo.attack + "</span>"
    : "<span>相棒はまだ選んでいないよ</span>";
  const bg = BACKGROUNDS[Math.floor(Math.random() * BACKGROUNDS.length)];
  $("b-main").style.backgroundImage = "url(" + bg.img + ")";
  $("stage").textContent = "STAGE " + String(unit.level).padStart(2, "0");
  $("battle-unit").textContent = unit.title;
  feedback("バトルスタート！");
  state.answer = ""; state.answer2 = "";
  setDrawEnabled(true);
  state.battle = new Battle({
    unit,
    onUpdate: render,
    onFinish: finish,
    onFeedback: f => feedback(f.hint ? f.text + " " + (f.hintLabel || "ヒント") + "：" + f.hint : f.text),
    options: { maxRounds: settings.count, difficulty: settings.difficulty, trait: state.char,
      enemyMaxHp: Math.round(enemy.hp * settings.count / 10 * PARTNER_STAGE_HP_FACTOR[pInfo ? pInfo.stage : 0]), playerMaxHp: levelInfo(save.xp).maxHp, xpRate: xpRateFor(unit.level),
      partnerStage: pInfo ? pInfo.stage : 0, partnerAttr: pInfo ? pInfo.attr : null, enemyAttr: enemy.attr, strong }
  });
  screen("battle");
  playSound("start");
  state.battle.start();
}

// ===== 特訓（間違えた問題そのものを出す。敵・HP・タイマーはない） =====
function mistakeToQuestion(m) {
  const fmt = m.answerFormat || (m.answerText && m.answerText.indexOf("あまり") >= 0 ? "remainder" : null);
  let remainder = (m.remainder ?? null);
  if (fmt === "remainder" && remainder === null && m.answerText) { const mm = /あまり\s*(\d+)/.exec(m.answerText); if (mm) remainder = Number(mm[1]); }
  const q = { display: m.display, answer: m.answer, answerText: m.answerText || null, answerFormat: fmt, remainder, pairAnswer: (m.pairAnswer ?? null), pairLabels: m.pairLabels || null, explanation: m.explanation || null, hint: m.hint || null, stepHint: m.stepHint || null, unitId: m.unitId, unitTitle: m.unitTitle, type: m.type || null, fromRecord: true };
  if (!q.hint) { const h = questionHints(UNIT_BY_ID[m.unitId], q); q.hint = h.hint; q.stepHint = h.stepHint; }
  return q;
}
function questionToMistake(q, type) {
  return { type: type || q.type || null, display: q.display, answer: q.answer, answerText: q.answerText || (q.answerFormat === "remainder" ? q.answer + " あまり " + q.remainder : null), answerFormat: q.answerFormat || null, remainder: q.remainder ?? null, pairAnswer: q.pairAnswer ?? null, pairLabels: q.pairLabels || null, explanation: q.explanation || null, hint: q.hint || null, stepHint: q.stepHint || null, unitId: q.unitId, unitTitle: q.unitTitle };
}
function startTraining(targetIds) {
  const ids = (targetIds || [...new Set(save.mistakes.map(m => m.unitId))]).filter(id => UNIT_BY_ID[id] && UNIT_BY_ID[id].generator !== "future");
  if (state.battle) state.battle.stop();
  state.battle = null;
  state.mode = "training";
  $("b-main").classList.add("training");
  $("stage").textContent = "TRAINING";
  $("battle-unit").textContent = "苦手特訓";
  $("retry").textContent = "もう一度特訓 ↻";
  if (!ids.length) {
    // 記録が0件のときの空状態
    state.training = null;
    $("battle").classList.add("is-empty");
    $("training-empty").classList.remove("hidden");
    feedback("");
    screen("battle");
    return;
  }
  $("battle").classList.remove("is-empty");
  $("training-empty").classList.add("hidden");
  // 特訓は、記録した「間違えた問題そのもの」から出す。足りない分は単元の新しい問題で補う
  const seenQueue = new Set();
  const queue = save.mistakes.filter(m => ids.includes(m.unitId)).map(mistakeToQuestion)
    .filter(q => { if (seenQueue.has(q.display)) return false; seenQueue.add(q.display); return true; });
  for (let i = queue.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [queue[i], queue[j]] = [queue[j], queue[i]]; }
  state.training = { targetUnitIds: ids, queue, solved: 0, answered: 0, firstTryCorrect: 0, wrongCount: 0, seenDisplays: new Set(), maxQuestions: 10, current: null, currentUnitId: null, startedAt: Date.now() };
  $("round").textContent = "正解 0 / 10";
  $("combo").textContent = "✦ 特訓中";
  $("progressbar").style.width = "0%";
  setDrawEnabled(true);
  clearCanvas();
  feedback("特訓スタート！ あせらず考えよう。");
  screen("battle");
  nextTrainingQuestion();
}
function nextTrainingQuestion() {
  const t = state.training;
  if (!t) return;
  let q, unitId;
  if (t.queue && t.queue.length) { q = t.queue.shift(); unitId = q.unitId; t.seenDisplays.add(q.display); }
  else { unitId = t.targetUnitIds[Math.floor(Math.random() * t.targetUnitIds.length)]; q = generateUnique(UNIT_BY_ID[unitId], t.seenDisplays); }
  t.current = q;
  t.wrongCount = 0;
  t.currentUnitId = unitId;
  setupAnswerFields(q);
  if (q.fromRecord && q.type && MISTAKE_TYPE_LABELS[q.type]) feedback("まえは「" + MISTAKE_TYPE_LABELS[q.type] + "」だったかも。気をつけて解こう！");
  setRichText($("question"), q.display + " = ?");
  $("round").textContent = "正解 " + t.solved + " / " + t.maxQuestions;
  $("progressbar").style.width = (t.solved / t.maxQuestions * 100) + "%";
  clearCanvas();
}
function recordTrainingMistake(q) { storeMistake(questionToMistake(q, classifyMistake(q, Number(state.answer), Number(state.answer2)))); }
function submitTraining() {
  const t = state.training;
  if (!t || !t.current || !state.answer) return;
  if (isPair(t.current) && state.answer2 === "") { setActiveField(2); feedback(pairPrompt(t.current)); return; }
  t.answered++;
  const secondExpected = t.current.answerFormat === "pair" ? t.current.pairAnswer : t.current.remainder;
  const ok = isPair(t.current)
    ? (Number(state.answer) === t.current.answer && Number(state.answer2) === secondExpected)
    : (Number(state.answer) === t.current.answer);
  if (ok) {
    playSound("correct");
    if (t.wrongCount === 0) t.firstTryCorrect++;
    t.solved++;
    if (t.current.fromRecord) {
      const beforeCount = save.mistakes.length;
      save.mistakes = save.mistakes.filter(m => !(m.unitId === t.currentUnitId && m.display === t.current.display));
      const overcomeNow = beforeCount - save.mistakes.length;
      save.overcomeCount = (save.overcomeCount || 0) + overcomeNow;
      const bond = addBond(overcomeNow * 2);
      feedback("正解！ この問題を克服したよ！" + (bond ? " 相棒のきずな +" + bond : ""));
    } else feedback("正解！");
    state.answer = ""; state.answer2 = "";
    $("answer").textContent = "✓"; $("answer2").textContent = "✓";
    persist();
    if (t.solved >= t.maxQuestions) { finishTraining(); return; }
    setTimeout(() => { if (state.mode === "training") nextTrainingQuestion(); }, 350);
  } else {
    playSound("wrong");
    t.wrongCount++;
    recordTrainingMistake(t.current);
    // ヒントは段階表示：1回目は問いかけ、2回目は過程の一歩目、それでも解けなければ答え入りの解説
    const staged = t.wrongCount === 1
      ? { text: t.current.hint, label: "ヒント" }
      : t.wrongCount === 2
        ? { text: t.current.stepHint || t.current.hint, label: "ヒント" }
        : { text: t.current.explanation, label: "こたえの解説" };
    feedback(staged.text ? ("もう一度！ " + staged.label + "：" + staged.text) : "もう一度！ 問題はそのまま。ゆっくり考えよう。");
    $("answer").textContent = "もう一度"; $("answer2").textContent = "?";
    state.answer = ""; state.answer2 = "";
    setActiveField(1);
    persist();
    shakeQuestion();
  }
}
function finishTraining() {
  const t = state.training;
  if (!t) return;
  const accuracy = t.maxQuestions ? Math.round((t.firstTryCorrect || 0) / t.maxQuestions * 100) : 0;
  const beforeLevel = levelOf(save.xp);
  const xp = t.solved * 2;
  save.xp += xp;
  save.sessions.push({ mode: "training", unitId: "mixed-training", correct: t.solved, answered: t.answered, firstTryCorrect: t.firstTryCorrect || 0, maxRounds: t.maxQuestions, accuracy, duration: Math.round((Date.now() - t.startedAt) / 1000), at: Date.now() });
  persist();
  $("resulticon").textContent = "✦";
  $("resulttitle").textContent = "特訓終了！";
  $("resultmessage").textContent = "最後までよく取り組んだね。記録した問題は、特訓で正解すると1つずつ克服できるよ。";
  showLevelResult(beforeLevel);
  $("correct").textContent = t.solved + "/" + t.maxQuestions;
  $("accuracy").textContent = accuracy + "%";
  $("earned").textContent = "+" + xp;
  $("bestcombo").textContent = "—";
  $("next-unit").classList.add("hidden");
  $("result-training").classList.add("hidden");
  $("mistakes-title").textContent = "練習中の問題";
  $("mistakes").classList.toggle("hidden", !save.mistakes.length);
  $("mistakelist").innerHTML = "";
  save.mistakes.slice(0, 12).forEach(m => {
    const d = document.createElement("div");
    d.className = "mistake-item";
    const s = document.createElement("span");
    fillRichText(s, m.unitTitle + " · " + m.display + " = " + (m.answerText || m.answer));
    d.append(s);
    $("mistakelist").append(d);
  });
  $("retry").textContent = "もう一度特訓 ↻";
  renderBondInfo(0);
  playSound("clear");
  screen("result");
}

// ===== 図鑑 =====
let dexFilter = "zako";
function renderDex() {
  const dex = save.dex || {};
  const registered = Object.keys(dex).length;
  const totalKills = Object.values(dex).reduce((a, b) => a + b, 0);
  $("dex-progress").textContent = "登録 " + registered + " / " + MONSTER_LIST.length + " 体 ・ たおした回数 合計 " + totalKills + " 回";
  const grid = $("dex-grid");
  grid.innerHTML = "";
  MONSTER_LIST.filter(m => dexFilter === "all" || m.set === dexFilter).forEach(m => {
    const n = dex[m.id] || 0;
    const d = document.createElement("div");
    d.className = "dex-cell" + (n ? "" : " unknown");
    const img = document.createElement("img");
    img.loading = "lazy";
    img.decoding = "async";
    img.src = m.img;
    img.alt = "";
    const b = document.createElement("b");
    b.textContent = n ? m.name : "？？？";
    const s = document.createElement("small");
    s.innerHTML = (m.set === "boss" ? "ボス" : m.set === "last" ? "ラスエボ" : m.set === "evo" ? "エボル" : "通常") + " " + attrChip(attributeOf(m.id)) + (n ? " ・ " + n + "回たおした" : "");
    d.append(img, b, s);
    // 相棒にできるのは通常の姿だけ。進化はきずながたまってから（エボル・ラスエボ・ボスには出さない）
    if (n && m.set === "zako") {
      const btn = document.createElement("button");
      btn.type = "button";
      const current = isCurrentPartnerForm(m);
      btn.className = "dex-partner-btn" + (current ? " current" : "");
      btn.textContent = current ? "🤝 相棒中" : "相棒にする";
      btn.disabled = current;
      btn.onclick = () => { if (setPartnerFromDex(m)) renderDex(); };
      d.append(btn);
      if (current) d.classList.add("is-partner");
    }
    grid.append(d);
  });
}

// ===== 手書きキャンバス =====
const canvas = $("work-canvas"), ctx = canvas.getContext("2d");
let drawing = false, drawEnabled = false, lastPoint = null;
function resizeCanvas() {
  const rect = canvas.getBoundingClientRect(), dpr = Math.max(1, window.devicePixelRatio || 1);
  if (!rect.width || !rect.height) return;
  const old = document.createElement("canvas");
  old.width = canvas.width; old.height = canvas.height;
  if (old.width && old.height) old.getContext("2d").drawImage(canvas, 0, 0);
  canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#315f8d"; ctx.lineWidth = 3.2;
  if (old.width && old.height) ctx.drawImage(old, 0, 0, old.width, old.height, 0, 0, rect.width, rect.height);
}
function clearCanvas() { ctx.clearRect(0, 0, canvas.width, canvas.height); }
function setDrawEnabled(enabled) {
  drawEnabled = enabled;
  canvas.classList.toggle("drawing", enabled);
  $("draw-toggle").classList.toggle("active", enabled);
  $("draw-toggle").setAttribute("aria-pressed", String(enabled));
  $("draw-toggle").textContent = enabled ? "✍ 手書き ON" : "✍ 手書き OFF";
}
function pointFromEvent(e) { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
canvas.addEventListener("pointerdown", e => {
  const active = state.mode === "training" ? !!state.training : !!(state.battle && !state.battle.finished);
  if (!drawEnabled || !active) return;
  e.preventDefault(); canvas.setPointerCapture(e.pointerId); drawing = true; lastPoint = pointFromEvent(e);
  ctx.beginPath(); ctx.arc(lastPoint.x, lastPoint.y, 1.5, 0, Math.PI * 2); ctx.fillStyle = "#315f8d"; ctx.fill();
});
canvas.addEventListener("pointermove", e => {
  if (!drawing || !drawEnabled) return;
  e.preventDefault(); const p = pointFromEvent(e);
  ctx.beginPath(); ctx.moveTo(lastPoint.x, lastPoint.y); ctx.lineTo(p.x, p.y); ctx.stroke(); lastPoint = p;
});
function stopDrawing() { drawing = false; lastPoint = null; }
canvas.addEventListener("pointerup", stopDrawing);
canvas.addEventListener("pointercancel", stopDrawing);
canvas.addEventListener("lostpointercapture", stopDrawing);
$("draw-toggle").onclick = () => setDrawEnabled(!drawEnabled);
$("draw-clear").onclick = clearCanvas;
window.addEventListener("resize", resizeCanvas);
if ("ResizeObserver" in window) new ResizeObserver(resizeCanvas).observe(canvas);
requestAnimationFrame(resizeCanvas);

// ===== 入力 =====
function typeDigit(k) {
  if (k === "clear") { setFieldValue(""); return true; }
  if (k === ".") {
    if (state.activeField === 2) return true;
    const v = fieldValue();
    if (v.includes(".")) return true;
    setFieldValue(v === "" ? "0." : v + ".");
    return true;
  }
  if (/^\d$/.test(k)) { const v = fieldValue(); if (v.length < 8) setFieldValue(v + k); return true; }
  return false;
}
function key(k) {
  if (state.mode === "training") {
    if (!state.training || !state.training.current) return;
    if (k === "enter") { submitTraining(); return; }
    typeDigit(k);
    return;
  }
  if (!state.battle || state.battle.finished) return;
  if (typeDigit(k)) return;
  if (k === "enter") {
    if (state.answer === "") return;
    const q = state.battle.question;
    if (isPair(q) && state.answer2 === "") { setActiveField(2); feedback(pairPrompt(q)); return; }
    const submitted = state.answer, submitted2 = state.answer2;
    const result = state.battle.submit(submitted, submitted2);
    if (result.accepted) {
      if (result.correct) {
        $("answer").textContent = submitted + " ✓";
        if (isPair(q)) $("answer2").textContent = submitted2 + " ✓";
      } else {
        state.answer = ""; state.answer2 = "";
        $("answer").textContent = "もう一度"; $("answer2").textContent = "?";
        setActiveField(1);
      }
    }
  }
}
$("answer").onclick = () => setActiveField(1);
$("answer2").onclick = () => setActiveField(2);
$("keypad").addEventListener("click", e => {
  const b = e.target.closest("button[data-key]");
  if (b) { playSound("click"); key(b.dataset.key); }
});
window.addEventListener("keydown", e => {
  if ($("battle").classList.contains("hidden")) return;
  if (/^\d$/.test(e.key)) key(e.key);
  else if (e.key === "Backspace") key("clear");
  else if (e.key === ".") key(".");
  else if (e.key === "Enter") key("enter");
});
$("start").onclick = start;
$("training-open").onclick = () => startTraining();
$("training-empty-home").onclick = goHome;
function openDex() { const banner = $("dex-banner"); if (!banner.getAttribute("src")) banner.src = GROUP_SCENES.standby; renderDex(); screen("dex"); }
$("dex-open").onclick = openDex;
$("dex-back").onclick = () => screen("home");
$("record-open").onclick = () => { renderRecord(); screen("record"); };
$("record-back").onclick = () => screen("home");
document.querySelectorAll("#dex-tabs button").forEach(b => {
  b.onclick = () => {
    dexFilter = b.dataset.dex;
    document.querySelectorAll("#dex-tabs button").forEach(x => x.classList.toggle("selected", x === b));
    renderDex();
  };
});
$("retry").onclick = () => {
  if (state.mode === "training") startTraining(state.training ? state.training.targetUnitIds : undefined);
  else start();
};
$("back").onclick = goHome;
$("result-home").onclick = goHome;
$("special-use").onclick = () => { if (state.battle) state.battle.activateSpecial(); };
$("sound-toggle").onclick = () => { settings.sound = !settings.sound; saveSettings(); updateSoundToggle(); if (settings.sound) playSound("correct"); };
$("furi-toggle").onclick = () => {
  settings.furigana = !settings.furigana; saveSettings(); updateFuriToggle();
  if (settings.furigana) startFurigana(); else stopFurigana();
};

// ===== 画像の読み込み失敗時の逃げ道 =====
function guardImg(img, fallback) {
  if (!img) return;
  img.addEventListener("error", () => { img.classList.add("hidden"); if (fallback) fallback.classList.remove("hidden"); });
  img.addEventListener("load", () => { img.classList.remove("hidden"); if (fallback) fallback.classList.add("hidden"); });
}
guardImg($("player-img"), $("player-fallback"));
guardImg($("partner-img"), null);
guardImg($("enemy-img"), $("enemy-fallback"));
guardImg($("hero-img"), null);
guardImg($("dex-banner"), null);
// 図鑑バナーは図鑑を開いたときに読み込む（入口では非表示画面の画像を読まない）

// ===== 入口のヒーロー（ファンタジーのアクション集合絵をランダム表示） =====
// 絵は切り取らず、1枚のイラストとして全体を見せる（パネル右下に contain で全体表示）。
const HERO_ARTS = (GROUP_SCENES.action && GROUP_SCENES.action.length) ? GROUP_SCENES.action : [HERO_IMAGE];
$("hero-img").src = HERO_ARTS[Math.floor(Math.random() * HERO_ARTS.length)];
$("hero-img").addEventListener("error", () => {
  if (!$("hero-img").src.includes("group-fantasy-departure")) $("hero-img").src = HERO_IMAGE;
});

// ===== 初期化 =====
updateSoundToggle();
updateFuriToggle();
if (settings.furigana) startFurigana();
persist();
renderPartnerPanel();
renderRecord();
renderOps();
renderChars();
renderSegs();
renderUnits();
