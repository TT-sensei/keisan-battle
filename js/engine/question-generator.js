// 四則計算の問題生成エンジン。単元カタログの設定から条件に合う問題を生成する。
const rand = (min, max) => {
  if (!Number.isInteger(min) || !Number.isInteger(max) || min > max) {
    throw new RangeError("問題の数の範囲が正しくありません。");
  }
  return Math.floor(Math.random() * (max - min + 1)) + min;
};

const formatNumber = value => new Intl.NumberFormat("ja-JP").format(value);

// すべての位を調べ、計算の途中で一度でもくり上がりが起きるか確認する。
function hasCarry(a, b) {
  let carry = 0;
  while (a > 0 || b > 0) {
    const sum = (a % 10) + (b % 10) + carry;
    if (sum >= 10) return true;
    carry = Math.floor(sum / 10);
    a = Math.floor(a / 10);
    b = Math.floor(b / 10);
  }
  return false;
}

// すべての位を調べ、計算の途中で一度でもくり下がりが起きるか確認する。
function hasBorrow(a, b) {
  let borrow = 0;
  let found = false;
  while (a > 0 || b > 0) {
    const digitA = a % 10;
    const digitB = b % 10;
    if (digitA - borrow < digitB) {
      borrow = 1;
      found = true;
    } else {
      borrow = 0;
    }
    a = Math.floor(a / 10);
    b = Math.floor(b / 10);
  }
  return found;
}

function addition(config) {
  const c = config || {};
  const minA = c.minA ?? 1;
  const maxA = c.maxA ?? 9999;
  const minB = c.minB ?? 1;
  const maxB = c.maxB ?? 9999;

  for (let attempt = 0; attempt < 5000; attempt++) {
    const a = rand(minA, maxA);
    const b = rand(minB, maxB);
    const carries = hasCarry(a, b);
    if (c.carry === true && !carries) continue;
    if (c.carry === false && carries) continue;
    const answer = a + b;
    return {
      a, b, operator: "+", answer,
      display: formatNumber(a) + " + " + formatNumber(b),
      explanation: formatNumber(a) + " と " + formatNumber(b) + " を合わせると " + formatNumber(answer) + " です。"
    };
  }
  throw new Error("この条件に合うたし算を作れませんでした。単元の数の範囲を確認してください。");
}

function subtraction(config) {
  const c = config || {};
  const minA = c.minA ?? 10;
  const maxA = c.maxA ?? 9999;
  const minB = c.minB ?? 1;
  const maxB = c.maxB ?? 9999;

  for (let attempt = 0; attempt < 5000; attempt++) {
    const a = rand(minA, maxA);
    const upperB = Math.min(maxB, a);
    if (minB > upperB) continue;
    const b = rand(minB, upperB);
    const borrows = hasBorrow(a, b);
    if (c.borrow === true && !borrows) continue;
    if (c.borrow === false && borrows) continue;
    const answer = a - b;
    return {
      a, b, operator: "−", answer,
      display: formatNumber(a) + " − " + formatNumber(b),
      explanation: formatNumber(a) + " から " + formatNumber(b) + " をひくと " + formatNumber(answer) + " です。"
    };
  }
  throw new Error("この条件に合うひき算を作れませんでした。単元の数の範囲を確認してください。");
}

function missingAddend(config) {
  const c = config || {};
  const min = c.min ?? 1;
  const max = c.max ?? 10;
  const maxTotal = c.maxTotal ?? 20;
  for (let attempt = 0; attempt < 5000; attempt++) {
    const missing = rand(min, max);
    const known = rand(min, max);
    const total = missing + known;
    if (total > maxTotal) continue;
    return {
      a: missing, b: known, operator: "+", answer: missing,
      display: "□ + " + known + " = " + total,
      explanation: total + " − " + known + " = " + missing + " です。"
    };
  }
  throw new Error("この条件に合う□のたし算を作れませんでした。数の範囲を確認してください。");
}

function missingSubtrahend(config) {
  const c = config || {};
  const result = rand(c.minResult ?? 1, c.maxResult ?? 9);
  const missing = rand(c.minMissing ?? 1, c.maxMissing ?? 9);
  const total = result + missing;
  return {
    a: total, b: missing, operator: "−", answer: missing,
    display: total + " − □ = " + result,
    explanation: total + " − " + result + " = " + missing + " です。"
  };
}

function missingFactor(config) {
  const c = config || {};
  const factor = rand(c.min ?? 2, c.max ?? 9);
  const known = rand(c.min ?? 2, c.max ?? 9);
  return {
    a: factor, b: known, operator: "×", answer: factor,
    display: "□ × " + known + " = " + (factor * known),
    explanation: (factor * known) + " ÷ " + known + " = " + factor + " です。"
  };
}

function missingDivisor(config) {
  const c = config || {};
  const divisor = rand(c.min ?? 2, c.max ?? 9);
  const quotient = rand(1, 9);
  const dividend = divisor * quotient;
  return {
    a: dividend, b: divisor, operator: "÷", answer: divisor,
    display: dividend + " ÷ □ = " + quotient,
    explanation: dividend + " ÷ " + quotient + " = " + divisor + " です。"
  };
}

function multiplication(config) {
  const c = config || {};
  const a = rand(c.minA ?? 1, c.maxA ?? 9999);
  const b = rand(c.minB ?? 1, c.maxB ?? 9);
  const answer = a * b;
  return {
    a, b, operator: "×", answer,
    display: formatNumber(a) + " × " + formatNumber(b),
    explanation: formatNumber(a) + " を " + b + " こ分にすると " + formatNumber(answer) + " です。"
  };
}

function division(config) {
  const c = config || {};
  if (c.remainder) {
    throw new Error("あまりのあるわり算は、商とあまりの入力に対応後に公開します。");
  }

  const minDividend = c.minDividend ?? 2;
  const maxDividend = c.maxDividend ?? 9999;
  const minDivisor = c.minDivisor ?? 2;
  const maxDivisor = c.maxDivisor ?? 9;
  const minQuotient = c.minQuotient ?? 1;
  const maxQuotient = c.maxQuotient ?? 9999;

  for (let attempt = 0; attempt < 5000; attempt++) {
    const divisor = rand(minDivisor, maxDivisor);
    const lowestQuotient = Math.max(minQuotient, Math.ceil(minDividend / divisor));
    const highestQuotient = Math.min(maxQuotient, Math.floor(maxDividend / divisor));
    if (lowestQuotient > highestQuotient) continue;

    const quotient = rand(lowestQuotient, highestQuotient);
    const dividend = divisor * quotient;
    return {
      a: dividend,
      b: divisor,
      operator: "÷",
      answer: quotient,
      remainder: 0,
      display: formatNumber(dividend) + " ÷ " + divisor,
      explanation: formatNumber(dividend) + " ÷ " + divisor + " = " + quotient + " です。"
    };
  }
  throw new Error("この条件に合うわり算を作れませんでした。単元の数の範囲を確認してください。");
}


function divisionRemainder(config) {
  const c = config || {};
  const divisor = rand(c.minDivisor ?? 2, c.maxDivisor ?? 9);
  const quotient = rand(c.minQuotient ?? 2, c.maxQuotient ?? 9);
  const remainder = rand(1, divisor - 1);
  const dividend = divisor * quotient + remainder;
  return {
    a: dividend, b: divisor, operator: "÷", answer: quotient, remainder,
    answerFormat: "remainder",
    display: formatNumber(dividend) + " ÷ " + divisor,
    explanation: formatNumber(dividend) + " ÷ " + divisor + " = " + quotient + " あまり " + remainder + " です。"
  };
}

function formatDecimal(scaledValue, places) {
  return (scaledValue / (10 ** places)).toFixed(places);
}
// 解説内の答え表記用: 末尾の0を落として、子どもが入力する答えと同じ表記にする
function trimDecimal(scaledValue, places) {
  const t = formatDecimal(scaledValue, places);
  return t.includes(".") ? t.replace(/0+$/, "").replace(/\.$/, "") : t;
}

function decimalAddition(config) {
  const c = config || {}, places = c.places ?? 1;
  const a = rand(c.minA ?? 1, c.maxA ?? 99);
  const b = rand(c.minB ?? 1, c.maxB ?? 99);
  const total = a + b, answer = total / (10 ** places);
  return {
    a, b, operator: "+", answer,
    display: formatDecimal(a, places) + " + " + formatDecimal(b, places),
    explanation: formatDecimal(a, places) + " と " + formatDecimal(b, places) + " を合わせると " + trimDecimal(total, places) + " です。"
  };
}

function decimalSubtraction(config) {
  const c = config || {}, places = c.places ?? 1;
  for (let attempt = 0; attempt < 5000; attempt++) {
    const a = rand(c.minA ?? 10, c.maxA ?? 999);
    const b = rand(c.minB ?? 1, Math.min(c.maxB ?? 99, a));
    if (a < b) continue;
    const difference = a - b, answer = difference / (10 ** places);
    return {
      a, b, operator: "−", answer,
      display: formatDecimal(a, places) + " − " + formatDecimal(b, places),
      explanation: formatDecimal(a, places) + " から " + formatDecimal(b, places) + " をひくと " + trimDecimal(difference, places) + " です。"
    };
  }
  throw new Error("この条件に合う小数のひき算を作れませんでした。");
}

function decimalMultiplication(config) {
  const c = config || {}, placesA = c.placesA ?? 1, placesB = c.placesB ?? 0;
  const a = rand(c.minA ?? 1, c.maxA ?? 999);
  const b = rand(c.minB ?? 1, c.maxB ?? 9);
  const product = a * b, places = placesA + placesB;
  const answer = product / (10 ** places);
  return {
    a, b, operator: "×", answer,
    display: formatDecimal(a, placesA) + " × " + formatDecimal(b, placesB),
    explanation: formatDecimal(a, placesA) + " に " + formatDecimal(b, placesB) + " をかけると " + trimDecimal(product, places) + " です。"
  };
}

function decimalDivision(config) {
  const c = config || {}, quotientPlaces = c.quotientPlaces ?? 1;
  const divisor = rand(c.divisorMin ?? 2, c.divisorMax ?? 9);
  const quotient = rand(c.minQuotient ?? 1, c.maxQuotient ?? 99);
  if (c.mode === "decimal") {
    const dividendScaled = divisor * quotient;
    const dividend = dividendScaled / 100;
    const divisorValue = divisor / 10;
    const answer = quotient / (10 ** quotientPlaces);
    return {
      a: dividendScaled, b: divisor, operator: "÷", answer,
      display: formatDecimal(dividendScaled, 2) + " ÷ " + formatDecimal(divisor, 1),
      explanation: formatDecimal(dividendScaled, 2) + " ÷ " + formatDecimal(divisor, 1) + " = " + answer + " です。"
    };
  }
  const dividendScaled = divisor * quotient;
  const answer = quotient / (10 ** quotientPlaces);
  return {
    a: dividendScaled, b: divisor, operator: "÷", answer,
    display: formatDecimal(dividendScaled, quotientPlaces) + " ÷ " + divisor,
    explanation: formatDecimal(dividendScaled, quotientPlaces) + " ÷ " + divisor + " = " + answer + " です。"
  };
}


function gcd(a, b) {
  while (b !== 0) [a, b] = [b, a % b];
  return a;
}

function average(config) {
  const c = config || {};
  for (let attempt = 0; attempt < 5000; attempt++) {
    const averageValue = rand(c.minAverage ?? 10, c.maxAverage ?? 100);
    const spread = c.spread ?? 12;
    const a = averageValue + rand(-spread, spread);
    const b = averageValue + rand(-spread, spread);
    const remaining = averageValue * 3 - a - b;
    const minValue = c.minAverage ?? 10, maxValue = c.maxAverage ?? 100;
    if ([a, b, remaining].some(value => value < minValue || value > maxValue)) continue;
    const values = [a, b, remaining];
    if (new Set(values).size < 3) continue;
    return {
      a, b, operator: "平均", answer: averageValue,
      display: values.join("・") + " の平均",
      explanation: values.join(" + ") + " = " + (averageValue * 3) + "。3つの数の平均は " + averageValue + " です。"
    };
  }
  throw new Error("平均の問題を作れませんでした。");
}

function commonMultiple(config) {
  const c = config || {};
  const a = rand(c.min ?? 2, c.max ?? 30);
  let b = rand(c.min ?? 2, c.max ?? 30);
  if (a === b) b = b === (c.max ?? 30) ? b - 1 : b + 1;
  const answer = (a * b) / gcd(a, b);
  return {
    a, b, operator: "最小公倍数", answer,
    display: a + " と " + b + " の最小公倍数",
    explanation: a + " と " + b + " の最小公倍数は " + answer + " です。"
  };
}

function commonDivisor(config) {
  const c = config || {};
  const maxV = c.max ?? 60;
  // 答え（最大公約数）が1ばかりにならないよう、先に公約数を決めてから2数を作る
  for (let attempt = 0; attempt < 5000; attempt++) {
    const g = rand(2, 12);
    const x = rand(2, 15);
    const y = rand(2, 15);
    if (x === y || gcd(x, y) !== 1) continue;
    const a = g * x, b = g * y;
    if (a > maxV || b > maxV) continue;
    return {
      a, b, operator: "最大公約数", answer: g,
      display: a + " と " + b + " の最大公約数",
      explanation: a + " と " + b + " の最大公約数は " + g + " です。"
    };
  }
  throw new Error("最大公約数の問題を作れませんでした。");
}

function sum(config) {
  const c = config || {};
  const values = [rand(c.min ?? 10, c.max ?? 100), rand(c.min ?? 10, c.max ?? 100), rand(c.min ?? 10, c.max ?? 100)];
  const answer = values.reduce((total, value) => total + value, 0);
  return {
    a: values[0], b: values[1], operator: "合計", answer,
    display: values.join("・") + " の合計",
    explanation: values.join(" + ") + " = " + answer + " です。"
  };
}

function percentage(config) {
  const c = config || {};
  const base = rand(Math.ceil((c.minBase ?? 100) / 20), Math.floor((c.maxBase ?? 1000) / 20)) * 20;
  const percent = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95][rand(0, 18)];
  const answer = base * percent / 100;
  return {
    a: base, b: percent, operator: "%", answer,
    display: base + " の " + percent + "%",
    explanation: base + " × " + percent + " ÷ 100 = " + answer + " です。"
  };
}

function percentageRate(config) {
  const c = config || {};
  const base = rand(Math.ceil((c.minBase ?? 100) / 20), Math.floor((c.maxBase ?? 1000) / 20)) * 20;
  const percent = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95][rand(0, 18)];
  const part = base * percent / 100;
  return {
    a: part, b: base, operator: "割合", answer: percent,
    display: part + " は " + base + " の何%",
    explanation: part + " ÷ " + base + " × 100 = " + percent + "% です。"
  };
}

function percentageBase(config) {
  const c = config || {};
  const base = rand(Math.ceil((c.minBase ?? 100) / 20), Math.floor((c.maxBase ?? 1000) / 20)) * 20;
  const percent = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95][rand(0, 18)];
  const part = base * percent / 100;
  return {
    a: part, b: percent, operator: "もとにする量", answer: base,
    display: part + " が " + percent + "% にあたる数",
    explanation: part + " ÷ " + (percent / 100) + " = " + base + " です。"
  };
}

function speed(config) {
  const c = config || {};
  const speedValue = rand(c.minSpeed ?? 20, c.maxSpeed ?? 120);
  const time = rand(c.minTime ?? 2, c.maxTime ?? 10);
  const distance = speedValue * time;
  const mode = rand(0, 2);
  if (mode === 1) {
    return {
      a: speedValue, b: time, operator: "道のり", answer: distance,
      display: "速さ " + speedValue + " m/分・時間 " + time + " 分。道のり（m）",
      explanation: speedValue + " × " + time + " = " + distance + " m です。"
    };
  }
  if (mode === 2) {
    return {
      a: distance, b: speedValue, operator: "時間", answer: time,
      display: "道のり " + distance + " m・速さ " + speedValue + " m/分。時間（分）",
      explanation: distance + " ÷ " + speedValue + " = " + time + " 分 です。"
    };
  }
  return {
    a: distance, b: time, operator: "速さ", answer: speedValue,
    display: "道のり " + distance + " m・時間 " + time + " 分。速さ（m/分）",
    explanation: distance + " ÷ " + time + " = " + speedValue + " m/分 です。"
  };
}

function reduceFraction(n, d) {
  const g = gcd(n, d);
  return [n / g, d / g];
}
function fracText(n, d) { return n + "/" + d; }
// 約分が実際に起きるときだけ「約分すると」と書く
function yakubunSuffix(n, d, rn, rd) {
  const g = gcd(n, d);
  return g > 1
    ? fracText(n, d) + " を " + g + " で約分すると " + fracText(rn, rd) + " です。"
    : "答えは " + fracText(rn, rd) + " です。";
}
function fractionResult(n, d, display, explanation) {
  const [rn, rd] = reduceFraction(n, d);
  return {
    a: n, b: d, operator: "分数", answer: rn, pairAnswer: rd,
    answerFormat: "pair", pairLabels: ["ぶんし", "ぶんぼ"],
    answerText: fracText(rn, rd),
    display, explanation
  };
}
function fractionAdd(config) {
  const c = config || {};
  for (let attempt = 0; attempt < 5000; attempt++) {
    if (c.sameDenominator) {
      const d = rand(c.minDenominator ?? 2, c.maxDenominator ?? 12);
      const n1 = rand(1, d - 1), n2 = rand(1, d - 1);
      if (gcd(n1, d) !== 1 || gcd(n2, d) !== 1) continue;
      if ((n1 + n2) % d === 0) continue;
      const [rn, rd] = reduceFraction(n1 + n2, d);
      return fractionResult(n1 + n2, d,
        fracText(n1, d) + " + " + fracText(n2, d),
        "分母はそのまま、分子どうしをたします。" + n1 + " + " + n2 + " = " + (n1 + n2) + "。" + yakubunSuffix(n1 + n2, d, rn, rd));
    }
    const d1 = rand(c.minDenominator ?? 2, c.maxDenominator ?? 9);
    const d2 = rand(c.minDenominator ?? 2, c.maxDenominator ?? 9);
    if (d1 === d2) continue;
    const n1 = rand(1, d1 - 1), n2 = rand(1, d2 - 1);
    if (gcd(n1, d1) !== 1 || gcd(n2, d2) !== 1) continue;
    const lcm = (d1 * d2) / gcd(d1, d2);
    const sum = n1 * (lcm / d1) + n2 * (lcm / d2);
    if (sum % lcm === 0) continue;
    const [rn, rd] = reduceFraction(sum, lcm);
    return fractionResult(sum, lcm,
      fracText(n1, d1) + " + " + fracText(n2, d2),
      "分母を " + lcm + " にそろえると " + fracText(n1 * (lcm / d1), lcm) + " + " + fracText(n2 * (lcm / d2), lcm) + " = " + fracText(sum, lcm) + "。" + yakubunSuffix(sum, lcm, rn, rd));
  }
  throw new Error("分数のたし算を作れませんでした。");
}
function fractionSub(config) {
  const c = config || {};
  for (let attempt = 0; attempt < 5000; attempt++) {
    if (c.sameDenominator) {
      const d = rand(c.minDenominator ?? 2, c.maxDenominator ?? 12);
      if (d < 3) continue;
      const n1 = rand(2, d - 1), n2 = rand(1, d - 1);
      if (gcd(n1, d) !== 1 || gcd(n2, d) !== 1) continue;
      if (n1 <= n2) continue;
      const [rn, rd] = reduceFraction(n1 - n2, d);
      return fractionResult(n1 - n2, d,
        fracText(n1, d) + " − " + fracText(n2, d),
        "分母はそのまま、分子どうしをひきます。" + n1 + " − " + n2 + " = " + (n1 - n2) + "。" + yakubunSuffix(n1 - n2, d, rn, rd));
    }
    const d1 = rand(c.minDenominator ?? 2, c.maxDenominator ?? 9);
    const d2 = rand(c.minDenominator ?? 2, c.maxDenominator ?? 9);
    if (d1 === d2) continue;
    const n1 = rand(1, d1 - 1), n2 = rand(1, d2 - 1);
    if (gcd(n1, d1) !== 1 || gcd(n2, d2) !== 1) continue;
    if (n1 * d2 <= n2 * d1) continue;
    const lcm = (d1 * d2) / gcd(d1, d2);
    const diff = n1 * (lcm / d1) - n2 * (lcm / d2);
    if (diff <= 0 || diff % lcm === 0) continue;
    const [rn, rd] = reduceFraction(diff, lcm);
    return fractionResult(diff, lcm,
      fracText(n1, d1) + " − " + fracText(n2, d2),
      "分母を " + lcm + " にそろえると " + fracText(n1 * (lcm / d1), lcm) + " − " + fracText(n2 * (lcm / d2), lcm) + " = " + fracText(diff, lcm) + "。" + yakubunSuffix(diff, lcm, rn, rd));
  }
  throw new Error("分数のひき算を作れませんでした。");
}
function fractionMulInt(config) {
  const c = config || {};
  for (let attempt = 0; attempt < 5000; attempt++) {
    const d = rand(c.minDenominator ?? 2, c.maxDenominator ?? 12);
    const n = rand(1, d - 1);
    if (gcd(n, d) !== 1) continue;
    const k = rand(c.minMultiplier ?? 2, c.maxMultiplier ?? 9);
    if ((n * k) % d === 0) continue;
    const [rn, rd] = reduceFraction(n * k, d);
    return fractionResult(n * k, d,
      fracText(n, d) + " × " + k,
      "分母はそのまま、分子に " + k + " をかけます。" + n + " × " + k + " = " + (n * k) + "。" + yakubunSuffix(n * k, d, rn, rd));
  }
  throw new Error("分数×整数の問題を作れませんでした。");
}
function fractionDivInt(config) {
  const c = config || {};
  for (let attempt = 0; attempt < 5000; attempt++) {
  const d = rand(c.minDenominator ?? 2, c.maxDenominator ?? 12);
  const n = rand(1, d - 1);
  if (gcd(n, d) !== 1) continue;
  const k = rand(c.minDivisor ?? 2, c.maxDivisor ?? 9);
  const [rn, rd] = reduceFraction(n, d * k);
  return fractionResult(n, d * k,
    fracText(n, d) + " ÷ " + k,
    "分子はそのまま、分母に " + k + " をかけます。" + d + " × " + k + " = " + (d * k) + "。" + yakubunSuffix(n, d * k, rn, rd));
  }
  throw new Error("分数÷整数の問題を作れませんでした。");
}
function fractionMul(config) {
  const c = config || {};
  for (let attempt = 0; attempt < 5000; attempt++) {
    const d1 = rand(c.minDenominator ?? 2, c.maxDenominator ?? 9);
    const d2 = rand(c.minDenominator ?? 2, c.maxDenominator ?? 9);
    const n1 = rand(1, d1 - 1), n2 = rand(1, d2 - 1);
    if (gcd(n1, d1) !== 1 || gcd(n2, d2) !== 1) continue;
    const n = n1 * n2, d = d1 * d2;
    if (n % d === 0) continue;
    const [rn, rd] = reduceFraction(n, d);
    return fractionResult(n, d,
      fracText(n1, d1) + " × " + fracText(n2, d2),
      "分子どうし、分母どうしをかけます。" + n1 + " × " + n2 + " = " + n + "、" + d1 + " × " + d2 + " = " + d + "。" + yakubunSuffix(n, d, rn, rd));
  }
  throw new Error("分数×分数の問題を作れませんでした。");
}
function fractionDiv(config) {
  const c = config || {};
  for (let attempt = 0; attempt < 5000; attempt++) {
    const d1 = rand(c.minDenominator ?? 2, c.maxDenominator ?? 9);
    const d2 = rand(c.minDenominator ?? 2, c.maxDenominator ?? 9);
    const n1 = rand(1, d1 - 1), n2 = rand(1, d2 - 1);
    if (gcd(n1, d1) !== 1 || gcd(n2, d2) !== 1) continue;
    const n = n1 * d2, d = d1 * n2;
    if (n % d === 0) continue;
    const [rn, rd] = reduceFraction(n, d);
    return fractionResult(n, d,
      fracText(n1, d1) + " ÷ " + fracText(n2, d2),
      "わる数の分子と分母をひっくり返してかけます。" + fracText(n1, d1) + " × " + fracText(d2, n2) + " = " + fracText(n, d) + "。" + yakubunSuffix(n, d, rn, rd));
  }
  throw new Error("分数÷分数の問題を作れませんでした。");
}
function proportion(config) {
  const c = config || {};
  const k = rand(c.minK ?? 2, c.maxK ?? 12);
  const x = rand(2, c.maxX ?? 9);
  const answer = k * x;
  return {
    a: x, b: k, operator: "比例", answer,
    display: "yはxに比例し、x=1のときy=" + k + "。x=" + x + "のときのy",
    explanation: "yはxの " + k + " 倍です。" + x + " × " + k + " = " + answer + " です。"
  };
}
function algebraX(config) {
  const c = config || {};
  const maxV = c.maxValue ?? 50;
  const type = rand(0, 2);
  if (type === 0) {
    const x = rand(2, 30), a = rand(2, maxV), b = x + a;
    return {
      a, b, operator: "文字と式", answer: x,
      display: "x + " + a + " = " + b + " のxの値",
      explanation: b + " − " + a + " = " + x + "。x = " + x + " です。"
    };
  }
  if (type === 1) {
    const x = rand(2, 12), a = rand(2, 9), b = x * a;
    return {
      a, b, operator: "文字と式", answer: x,
      display: a + " × x = " + b + " のxの値",
      explanation: b + " ÷ " + a + " = " + x + "。x = " + x + " です。"
    };
  }
  const x = rand(2, 30), a = rand(2, maxV), b = x + a;
  return {
    a, b, operator: "文字と式", answer: x,
    display: b + " − x = " + a + " のxの値",
    explanation: b + " − " + a + " = " + x + "。x = " + x + " です。"
  };
}
function ratioSimplify(config) {
  const c = config || {};
  for (let attempt = 0; attempt < 5000; attempt++) {
    const g = rand(c.minG ?? 2, c.maxG ?? 12);
    const p = rand(1, 9), q = rand(1, 9);
    if (gcd(p, q) !== 1 || (p === 1 && q === 1)) continue;
    return {
      a: g * p, b: g * q, operator: "比", answer: p, pairAnswer: q,
      answerFormat: "pair", pairLabels: ["ひだり", "みぎ"],
      answerText: p + " : " + q,
      display: (g * p) + " : " + (g * q) + " を簡単に",
      explanation: "両方の数を " + g + " でわると " + p + " : " + q + " になります。"
    };
  }
  throw new Error("比の問題を作れませんでした。");
}

const generators = { addition, subtraction, multiplication, division, divisionRemainder, missingAddend, missingSubtrahend, missingFactor, missingDivisor, decimalAddition, decimalSubtraction, decimalMultiplication, decimalDivision, average, commonMultiple, commonDivisor, sum, percentage, percentageRate, percentageBase, speed, fractionAdd, fractionSub, fractionMulInt, fractionDivInt, fractionMul, fractionDiv, proportion, algebraX, ratioSimplify };


// ヒントは答えを含まない短い問いかけ。1回目の間違いで hint、2回目で stepHint、
// それでも解けなければ答え入りの explanation を出す（ヒントと答えの分離）。
export function questionHints(unit, q) {
  const c = (unit && unit.config) || {};
  const gen = unit && unit.generator;
  switch (gen) {
    case "addition":
      if ((c.maxA ?? 9999) <= 10) return { hint: "10のまとまりを作れるかな？", stepHint: "片方の数を、10になるように分けてみよう。" };
      if (c.carry === true) return { hint: "一の位から計算してみよう。くり上がりは十の位へいくよ。", stepHint: "位をそろえて、一の位どうしからたそう。10をこえたら、十の位に1くり上げるよ。" };
      if (c.carry === false) return { hint: "一の位どうし、十の位どうしをたしてみよう。", stepHint: "位をそろえて、右の位から順にたしていこう。" };
      return { hint: "一の位から計算してみよう。10をこえたらくり上がりだよ。", stepHint: "位をそろえて、右の位から順にたしていこう。" };
    case "subtraction":
      if ((c.maxA ?? 9999) <= 20) return { hint: "10のまとまりから引く形にできるかな？", stepHint: "引く数を分けて、まず10から引いてみよう。" };
      if (c.borrow === true) return { hint: "一の位から計算してみよう。引けなかったら、十の位から1借りてくるよ。", stepHint: "位をそろえて右から引こう。借りてきたら、十の位が1へるのを忘れずに。" };
      if (c.borrow === false) return { hint: "一の位どうし、十の位どうしを引いてみよう。", stepHint: "位をそろえて、右の位から順に引いていこう。" };
      return { hint: "一の位から計算してみよう。引けなかったら、となりの位から借りてくるよ。", stepHint: "位をそろえて、右の位から順に引いていこう。" };
    case "missingAddend":
      return { hint: "□は、全部の数から分かっている数を引くと分かるよ。", stepHint: "全部の数から、見えている数を引いてみよう。" };
    case "missingSubtrahend":
      return { hint: "□は、はじめの数から残った数を引くと分かるよ。", stepHint: "はじめの数から、残った数を引いてみよう。" };
    case "missingFactor":
      return { hint: "九九の何の段か考えてみよう。", stepHint: "答えを、見えている数でわると□が分かるよ。" };
    case "missingDivisor":
      return { hint: "□は、わられる数を商でわると分かるよ。", stepHint: "わり算を逆向きに考えてみよう。" };
    case "multiplication":
      if ((c.maxA ?? 9999) <= 9) return { hint: "九九を思い出してみよう。何の段かな？", stepHint: "同じ数を何回たすか、数えてみよう。" };
      if ((c.maxB ?? 9) >= 10) return { hint: "一の位から順にかけていこう。くり上がりを忘れずに。", stepHint: "かける数を一の位と十の位に分けて、順に計算しよう。" };
      return { hint: "一の位から順にかけていこう。くり上がりを忘れずに。", stepHint: "位ごとに分けてかけて、くり上がりは次の位へいくよ。" };
    case "division":
      return { hint: "商を立てて、かけ算で確かめよう。", stepHint: "わる数に何をかけると、わられる数に近づくかな？" };
    case "divisionRemainder":
      return { hint: "商を立てたら、あまりがわる数より小さいか確かめよう。", stepHint: "わる数×商を引いた残りがあまりだよ。あまりはわる数より小さくなるよ。" };
    case "decimalAddition":
      return { hint: "小数点をそろえて、位を合わせて計算しよう。", stepHint: "小数点の位置をそろえて、整数のたし算と同じように計算しよう。" };
    case "decimalSubtraction":
      return { hint: "小数点をそろえて、位を合わせて計算しよう。", stepHint: "小数点の位置をそろえて、整数のひき算と同じように計算しよう。" };
    case "decimalMultiplication":
      return { hint: "小数点の位置は、かけたあとに決まるよ。", stepHint: "まず小数点をないものとしてかけ算して、あとで小数点の位置を決めよう。" };
    case "decimalDivision":
      if (c.mode === "decimal") return { hint: "商の小数点の位置に気をつけよう。", stepHint: "わられる数とわる数をどちらも10倍すると、整数のわり算になるよ。" };
      return { hint: "商の小数点の位置に気をつけよう。", stepHint: "小数点の位置をそろえて、整数のわり算と同じように進めよう。" };
    case "average":
      return { hint: "平均は、合計を個数でわると分かるよ。", stepHint: "まず3つの数の合計を出してみよう。" };
    case "commonMultiple":
      return { hint: "両方の倍数を小さい順に書き出してみよう。", stepHint: "大きい方の数の倍数から調べると、早く見つかるよ。" };
    case "commonDivisor":
      return { hint: "両方をわり切れる数を探してみよう。", stepHint: "小さい方の数の約数から調べると、早く見つかるよ。" };
    case "sum":
      return { hint: "2つの数を先にたしてから、残りをたそう。", stepHint: "10や100のまとまりになる組み合わせはないかな？" };
    case "percentage":
      return { hint: "もとにする量の何%か考えよう。10%は10分の1だよ。", stepHint: "まず10%の大きさを出して、そこから考えてみよう。" };
    case "percentageRate":
      return { hint: "比べる量÷もとにする量で割合が出るよ。", stepHint: "割合に100をかけると%になるよ。" };
    case "percentageBase":
      return { hint: "%を小数に直して、わり算してみよう。", stepHint: "比べる量÷割合（小数）でもとにする量が分かるよ。" };
    case "speed":
      if (q && q.operator === "道のり") return { hint: "道のり＝速さ×時間だよ。", stepHint: "速さに時間をかけてみよう。" };
      if (q && q.operator === "時間") return { hint: "時間＝道のり÷速さだよ。", stepHint: "道のりを速さでわってみよう。" };
      return { hint: "速さ＝道のり÷時間だよ。", stepHint: "道のりを時間でわってみよう。" };
    case "fractionAdd":
      if (c.sameDenominator) return { hint: "分母はそのまま、分子どうしをたそう。", stepHint: "たしたあと、約分できるか確かめよう。" };
      return { hint: "分母をそろえる（通分）と計算できるよ。", stepHint: "分母の最小公倍数を探してみよう。" };
    case "fractionSub":
      if (c.sameDenominator) return { hint: "分母はそのまま、分子どうしをひこう。", stepHint: "ひいたあと、約分できるか確かめよう。" };
      return { hint: "分母をそろえる（通分）と計算できるよ。", stepHint: "分母の最小公倍数を探してみよう。" };
    case "fractionMulInt":
      return { hint: "分母はそのまま、分子に整数をかけよう。", stepHint: "かけたあと、約分できるか確かめよう。" };
    case "fractionDivInt":
      return { hint: "分子はそのまま、分母に整数をかけよう。", stepHint: "かけたあと、約分できるか確かめよう。" };
    case "fractionMul":
      return { hint: "分子どうし、分母どうしをかけよう。", stepHint: "かけたあと、約分できるか確かめよう。" };
    case "fractionDiv":
      return { hint: "わる数の分子と分母をひっくり返してかけよう。", stepHint: "ひっくり返したら、分子どうし・分母どうしをかけよう。" };
    case "proportion":
      return { hint: "xが1のときのyが、比例の定数だよ。", stepHint: "y＝定数×x の式に当てはめてみよう。" };
    case "algebraX":
      return { hint: "xだけを残すには、反対の計算をしよう。", stepHint: "両側に同じ計算をして、xだけにしてみよう。" };
    case "ratioSimplify":
      return { hint: "両方の数を、同じ数でわって簡単にしよう。", stepHint: "両方をわり切れる一番大きい数を探してみよう。" };
    default:
      return { hint: "問題をもう一度見て、どの計算か確かめよう。", stepHint: "位や単位をそろえて、順に計算してみよう。" };
  }
}

export function generateQuestion(unit) {
  if (!unit || !generators[unit.generator]) {
    throw new Error("この単元の問題はまだ準備中です。");
  }
  const question = generators[unit.generator](unit.config);
  return Object.assign(
    question,
    questionHints(unit, question),
    {
      unitId: unit.id,
      unitTitle: unit.title,
      createdAt: Date.now()
    }
  );
}
