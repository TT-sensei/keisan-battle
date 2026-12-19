import { classifyMistake } from "../engine/mistake-types.js";
// CPUバトル進行。問題への回答とナビアンの攻撃周期を独立して管理する。
// 敵の攻撃間隔は単元レベルで大きく開く（大きい数の計算ほど考える・書く時間がかかるため）
const ATTACK_INTERVALS = { 1: 20000, 2: 26000, 3: 32000, 4: 39000, 5: 46000 };
// 難易度は敵の攻撃間隔とダメージだけを変える。問題の数や内容は変えない。
// 敵側の数値（ダメージ・間隔係数）は従来どおり。
// missDamage は同じ問題で2回目以降に間違えたときの小ダメージ（適当入力の予防）。
// 敵の攻撃ダメージの半分にして、じっくり考える子の邪魔をしない大きさにする。
const DIFFICULTY = {
  easy: { intervalFactor: 1.3, enemyDamage: 8, missDamage: 4 },
  normal: { intervalFactor: 1.0, enemyDamage: 10, missDamage: 5 },
  hard: { intervalFactor: 0.75, enemyDamage: 14, missDamage: 7 }
};
// 速く解くほどスピードボーナスが大きくなる（遅くてもペナルティはない）。
// 最速の目安は単元レベルで変わる（大きい数の計算ほど時間がかかるため）。
function speedBonusDamage(elapsedMs, level) {
  const fast = (3 + level) * 1000;
  if (elapsedMs <= fast) return 3;
  if (elapsedMs <= fast * 2) return 2;
  if (elapsedMs <= fast * 3.5) return 1;
  return 0;
}

export class Battle {
  constructor({ unit, onUpdate, onFinish, onFeedback, options = {} }) {
    this.unit = unit;
    this.onUpdate = onUpdate;
    this.onFinish = onFinish;
    this.onFeedback = onFeedback;
    this.maxRounds = options.maxRounds || 10;
    this.round = 1;
    this.playerMaxHp = Number.isFinite(options.playerMaxHp) ? options.playerMaxHp : 100;
    this.xpRate = Number.isFinite(options.xpRate) ? options.xpRate : 1; // 経験値の入り具合（自分のレベルより易しい単元の周回防止）
    this.playerHp = this.playerMaxHp;
    this.enemyMaxHp = options.enemyMaxHp || 100;
    this.enemyHp = this.enemyMaxHp;
    this.combo = 0;
    this.bestCombo = 0;
    this.correct = 0; // 正解した問題数（各問題1回だけ）
    this.answered = 0; // 入力した回答の総数
    this.firstTryCorrect = 0; // 最初の回答で正解した問題数
    this.attemptedRounds = 0; // 回答した問題数（初回正答率の分母。クリア・ゲームオーバー共通）
    this.currentQuestionWrong = false;
    this.currentQuestionAttempted = false;
    this.mistakes = [];
    this.xp = 0;
    this.special = 0;
    this.question = null;
    this.finished = false;
    this.acceptingAnswer = false;
    this.started = false;
    this.startedAt = Date.now();
    this.questionStartedAt = null;
    // ナビキャラ特性（trait）: riku=バランス / sora=まもり / kai=ひらめき / saku=回復 / tsuki=スピード / nami=パワー
    this.trait = options.trait || "riku";
    // 相棒ナビアン: 進化段階で攻撃力（通常2・エボル3・ラスエボ4）と必殺技のたまりやすさが変わる
    this.partnerStage = Math.max(0, Math.min(2, Number(options.partnerStage) || 0));
    this.partnerAttack = [2, 3, 4][this.partnerStage];
    this.partnerAttr = options.partnerAttr || null;
    this.enemyAttr = options.enemyAttr || null;
    this.strong = !!options.strong; // 属性相性が強いときだけ攻撃2倍（弱いときの半減はない）
    this.specialGain = (this.trait === "kai" ? 34 : 25) + (this.partnerStage === 2 ? 9 : 0);
    const difficulty = DIFFICULTY[options.difficulty] || DIFFICULTY.normal;
    this.enemyDamage = difficulty.enemyDamage;
    this.missDamage = difficulty.missDamage;
    const level = Math.max(1, Math.min(5, Number(unit.level) || 1));
    this.level = level;
    this.wrongCount = 0;
    let interval = ATTACK_INTERVALS[level] * difficulty.intervalFactor;
    if (this.trait === "tsuki") interval *= 1.15; // ツキ特性: 敵の攻撃が少しおそくなる
    this.enemyAttackInterval = Math.round(interval);
    this.nextEnemyAttackAt = null;
    this.clockTimer = null;
    this.nextQuestionTimer = null;
    this.enemyAttackCount = 0;
  }

  snapshot() {
    const remainingMs = this.nextEnemyAttackAt === null
      ? this.enemyAttackInterval
      : Math.max(0, this.nextEnemyAttackAt - Date.now());
    return {
      round: this.round,
      maxRounds: this.maxRounds,
      playerHp: this.playerHp,
      playerMaxHp: this.playerMaxHp,
      enemyHp: this.enemyHp,
      enemyMaxHp: this.enemyMaxHp,
      combo: this.combo,
      bestCombo: this.bestCombo,
      correct: this.correct,
      answered: this.answered,
      mistakes: this.mistakes,
      xp: this.xp,
      special: this.special,
      question: this.question,
      acceptingAnswer: this.acceptingAnswer,
      enemyAttackInterval: this.enemyAttackInterval,
      attackRemaining: Math.ceil(remainingMs / 1000),
      attackProgress: Math.max(0, Math.min(100,
        ((this.enemyAttackInterval - remainingMs) / this.enemyAttackInterval) * 100
      )),
      enemyAttackCount: this.enemyAttackCount,
      specialGain: this.specialGain,
      partnerAttack: this.partnerAttack,
      strong: this.strong
    };
  }

  start() {
    if (this.started || this.finished) return;
    this.started = true;
    this.startedAt = Date.now();
    this.resetEnemyAttackTimer();
    this.clockTimer = setInterval(() => this.tick(), 100);
    this.onUpdate({ type: "question-needed", battle: this.snapshot() });
  }

  setQuestion(question) {
    if (this.finished) return;
    this.question = question;
    this.wrongCount = 0;
    this.currentQuestionWrong = false;
    this.currentQuestionAttempted = false;
    this.questionStartedAt = Date.now();
    this.acceptingAnswer = true;
    this.onUpdate({ type: "question", battle: this.snapshot() });
  }

  tick() {
    if (this.finished || this.nextEnemyAttackAt === null || this.playerHp <= 0 || this.enemyHp <= 0) return;
    if (Date.now() >= this.nextEnemyAttackAt) {
      this.cpuAttack();
      return;
    }
    this.onUpdate({ type: "clock", battle: this.snapshot() });
  }

  resetEnemyAttackTimer() {
    this.nextEnemyAttackAt = Date.now() + this.enemyAttackInterval;
  }

  submit(raw, remainderRaw) {
    if (this.finished || !this.acceptingAnswer || !this.question || raw === "") {
      return { accepted: false };
    }
    const value = Number(raw);
    if (!Number.isFinite(value)) return { accepted: false };
    const twoField = this.question.answerFormat === "remainder" || this.question.answerFormat === "pair";
    if (twoField && (remainderRaw === "" || remainderRaw === undefined || !Number.isFinite(Number(remainderRaw)))) {
      return { accepted: false };
    }
    const expectedSecond = this.question.answerFormat === "pair" ? this.question.pairAnswer : this.question.remainder;
    const isCorrect = twoField
      ? (value === this.question.answer && Number(remainderRaw) === expectedSecond)
      : (value === this.question.answer);

    this.answered++;
    if (!this.currentQuestionAttempted) {
      this.currentQuestionAttempted = true;
      this.attemptedRounds++;
    }
    if (isCorrect) {
      this.acceptingAnswer = false;
      this.correct++;
      if (!this.currentQuestionWrong) this.firstTryCorrect++;
      this.combo++;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      // スピードボーナス: 速く正確に解くほど強く打てる（遅くてもペナルティはない）
      const elapsed = this.questionStartedAt === null ? Infinity : Date.now() - this.questionStartedAt;
      const speedBonus = speedBonusDamage(elapsed, this.level);
      // 敵HPが0になったら、その時点でクリア。問題数は目安で、倒すまで続ける。
      // 属性相性が強いときは相棒の攻撃分だけ2倍（コンボ・速さ分はそのまま）。
      let attackPart = this.partnerAttack * 3;
      if (this.trait === "nami") attackPart = Math.round(attackPart * 1.15); // ナミ特性: パワー
      if (this.strong) attackPart *= 2;
      const damage = attackPart + Math.min(4, this.combo) + (this.level - 1) + speedBonus;
      this.enemyHp = Math.max(0, this.enemyHp - damage);
      this.xp += 8 + Math.min(4, this.combo);
      this.special = Math.min(100, this.special + this.specialGain);
      let healed = 0;
      if (this.trait === "saku" && this.playerHp < this.playerMaxHp) { // サク特性: 正解で少し回復
        healed = Math.min(3, this.playerMaxHp - this.playerHp);
        this.playerHp += healed;
      }
      this.question = null;
      this.questionStartedAt = null;
      if (this.enemyHp <= 0 || this.playerHp <= 0) this.nextEnemyAttackAt = null;
      else this.resetEnemyAttackTimer();
      let text = "正解！ " + damage + " ダメージ！" + (this.strong ? " 属性が強い！2倍！" : "");
      if (speedBonus >= 3) text = "⚡⚡ とてもすばやい正解！ " + damage + " ダメージ！";
      else if (speedBonus >= 2) text = "⚡ すばやい正解！ " + damage + " ダメージ！";
      else if (speedBonus >= 1) text = "はやい正解！ " + damage + " ダメージ！";
      if (healed) text += " HPが " + healed + " 回復！";
      if (this.enemyHp <= 0) text += " たおした！";
      else if (this.special === 100) text = "正解！ 必殺技ゲージ MAX！";
      this.onFeedback({ kind: "success", text });
      this.onUpdate({ type: "correct", battle: this.snapshot(), damage });

      if (this.enemyHp <= 0) {
        this.finish(true);
      } else {
        this.nextQuestionTimer = setTimeout(() => {
          if (this.finished) return;
          this.round = this.correct + 1;
          this.onUpdate({ type: "question-needed", battle: this.snapshot() });
        }, 420);
      }
      return { accepted: true, correct: true };
    }

    this.combo = 0;
    this.currentQuestionWrong = true;
    this.wrongCount++;
    const alreadyRecorded = this.mistakes.some(m =>
      m.unitId === this.question.unitId && m.display === this.question.display
    );
    if (!alreadyRecorded) {
      this.mistakes.push({
        display: this.question.display,
        answer: this.question.answer,
        answerText: this.question.answerText
          || (this.question.answerFormat === "remainder"
            ? this.question.answer + " あまり " + this.question.remainder
            : null),
        answerFormat: this.question.answerFormat || null,
        remainder: this.question.remainder ?? null,
        pairAnswer: this.question.pairAnswer ?? null,
        pairLabels: this.question.pairLabels || null,
        explanation: this.question.explanation || null,
        hint: this.question.hint || null,
        stepHint: this.question.stepHint || null,
        unitId: this.question.unitId,
        unitTitle: this.question.unitTitle,
        type: classifyMistake(this.question, value, twoField ? Number(remainderRaw) : undefined)
      });
    }
    // ヒントは段階表示：1回目は短い問いかけ、2回目は過程の一歩目、
    // それでも解けなければ答え入りの解説（進行は止めない）
    const staged = this.wrongCount === 1
      ? { hint: this.question.hint || null, hintLabel: "ヒント" }
      : this.wrongCount === 2
        ? { hint: this.question.stepHint || this.question.hint || null, hintLabel: "ヒント" }
        : { hint: this.question.explanation || null, hintLabel: "こたえの解説" };
    // 1回目の間違いはダメージなし（問いかけだけ）。2回目以降は小ダメージ。
    // 適当に入力して当てる動きを止める。HPが0になったらゲームオーバー。
    let missDamage = 0;
    if (this.wrongCount >= 2) {
      missDamage = this.missDamage;
      if (this.trait === "sora") missDamage = Math.max(1, Math.round(missDamage * 0.7)); // ソラ特性: まもり
      this.playerHp = Math.max(0, this.playerHp - missDamage);
    }
    const gameOver = this.playerHp <= 0;
    this.onFeedback({
      kind: "miss",
      text: missDamage
        ? "ちがうよ。 " + missDamage + " ダメージ！" + (gameOver ? " HPが0になっちゃった…" : " もう一度考えてみよう！")
        : "ちがうよ。もう一度考えてみよう！",
      hint: staged.hint,
      hintLabel: staged.hintLabel
    });
    this.onUpdate({ type: "wrong", battle: this.snapshot(), damage: missDamage });
    if (gameOver) this.finish(false, true);
    return { accepted: true, correct: false };
  }

  cpuAttack() {
    if (this.finished || this.playerHp <= 0 || this.enemyHp <= 0) return;
    this.enemyAttackCount++;
    this.combo = 0;
    this.special = Math.max(0, this.special - 10);
    let damage = this.enemyDamage;
    if (this.trait === "sora") damage = Math.max(1, Math.round(damage * 0.7)); // ソラ特性: まもり
    this.playerHp = Math.max(0, this.playerHp - damage);
    const gameOver = this.playerHp <= 0;
    if (gameOver) this.nextEnemyAttackAt = null;
    else this.resetEnemyAttackTimer();
    this.onFeedback({ kind: "enemy", text: "ナビアンの攻撃！ " + damage + " ダメージ" + (gameOver ? " HPが0になっちゃった…" : "") });
    this.onUpdate({ type: "cpu", battle: this.snapshot(), damage });
    if (gameOver) this.finish(false, true);
  }

  activateSpecial() {
    if (this.finished || this.special < 100 || this.enemyHp <= 0) return false;
    this.special = 0;
    const damage = this.partnerAttack * 8 * (this.strong ? 2 : 1);
    this.enemyHp = Math.max(0, this.enemyHp - damage);
    if (this.enemyHp <= 0) this.nextEnemyAttackAt = null;
    this.onFeedback({ kind: "special", text: "必殺技発動！ " + damage + " ダメージ！" + (this.strong ? " 属性が強い！2倍！" : "") + (this.enemyHp <= 0 ? " たおした！" : "") });
    this.onUpdate({ type: "special", battle: this.snapshot(), damage });
    if (this.enemyHp <= 0) this.finish(true);
    return true;
  }

  clearTimers() {
    if (this.clockTimer !== null) clearInterval(this.clockTimer);
    if (this.nextQuestionTimer !== null) clearTimeout(this.nextQuestionTimer);
    this.clockTimer = null;
    this.nextQuestionTimer = null;
  }

  stop() {
    this.finished = true;
    this.clearTimers();
  }

  finish(win = this.enemyHp <= 0, gameOver = false) {
    if (this.finished) return;
    this.finished = true;
    this.acceptingAnswer = false;
    this.clearTimers();
    // クリア・ゲームオーバーとも、そこまでに挑戦した問題数で初回正答率を出す
    const attemptedRounds = this.attemptedRounds;
    const accuracy = attemptedRounds ? Math.round(this.firstTryCorrect / attemptedRounds * 100) : 0;
    this.onFinish({
      win,
      gameOver,
      attemptedRounds,
      correct: this.correct,
      answered: this.answered,
      firstTryCorrect: this.firstTryCorrect,
      maxRounds: this.maxRounds,
      accuracy,
      bestCombo: this.bestCombo,
      xp: Math.round((this.xp + (win ? 20 : 5)) * this.xpRate),
      mistakes: this.mistakes,
      unitId: this.unit.id,
      duration: Math.round((Date.now() - this.startedAt) / 1000)
    });
  }
}
