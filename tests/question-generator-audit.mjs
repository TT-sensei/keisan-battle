import assert from "node:assert/strict";
import { OPERATIONS } from "../js/data/units.js";
import { generateQuestion } from "../js/engine/question-generator.js";

const units = Object.values(OPERATIONS).flatMap(group => group.units);
const gcd = (a,b) => { while (b) [a,b]=[b,a%b]; return Math.abs(a); };
const near = (a,b) => Math.abs(a-b) < 1e-8;
const carry = (a,b) => { let c=0; while(a||b){const s=a%10+b%10+c;if(s>=10)return true;c=Math.floor(s/10);a=Math.floor(a/10);b=Math.floor(b/10);}return false; };
const borrow = (a,b) => { let c=0,found=false; while(a||b){if(a%10-c<b%10){c=1;found=true;}else c=0;a=Math.floor(a/10);b=Math.floor(b/10);}return found; };

function verify(unit,q){
  const c=unit.config||{};
  assert.equal(q.unitId,unit.id,"unitId");
  assert.ok(q.display,"display is present");
  assert.ok(q.explanation,"explanation is present");
  assert.ok(Number.isFinite(q.answer),"answer is finite");
  switch(unit.generator){
    case "sum": {
      const values=q.display.match(/^(\\d+)・(\\d+)・(\\d+) の合計$/);
      assert.ok(values,"sum display parse");
      const nums=values.slice(1).map(Number);
      assert.equal(q.answer,nums.reduce((total,value)=>total+value,0));
      assert.ok(nums.every(value=>value>=(c.min??10)&&value<=(c.max??100)));
      break;
    }
    case "addition":
      assert.equal(q.answer,q.a+q.b);
      assert.ok(q.a>=(c.minA??1)&&q.a<=(c.maxA??9999));
      assert.ok(q.b>=(c.minB??1)&&q.b<=(c.maxB??9999));
      if(c.carry!==undefined) assert.equal(carry(q.a,q.b),c.carry);
      break;
    case "subtraction":
      assert.ok(q.a>=q.b);
      assert.equal(q.answer,q.a-q.b);
      assert.ok(q.a>=(c.minA??10)&&q.a<=(c.maxA??9999));
      assert.ok(q.b>=(c.minB??1)&&q.b<=(c.maxB??9999));
      if(c.borrow!==undefined) assert.equal(borrow(q.a,q.b),c.borrow);
      break;
    case "multiplication":
      assert.equal(q.answer,q.a*q.b);
      assert.ok(q.a>=(c.minA??1)&&q.a<=(c.maxA??9999));
      assert.ok(q.b>=(c.minB??1)&&q.b<=(c.maxB??9));
      break;
    case "division":
      assert.ok(q.b>0);
      assert.equal(q.a%q.b,0);
      assert.equal(q.answer,q.a/q.b);
      assert.ok(q.a>=(c.minDividend??2)&&q.a<=(c.maxDividend??9999));
      assert.ok(q.b>=(c.minDivisor??2)&&q.b<=(c.maxDivisor??9));
      assert.ok(q.answer>=(c.minQuotient??1)&&q.answer<=(c.maxQuotient??9999));
      break;
    case "divisionRemainder":
      assert.equal(q.a,q.b*q.answer+q.remainder);
      assert.ok(q.remainder>=1&&q.remainder<q.b);
      assert.ok(q.b>=(c.minDivisor??2)&&q.b<=(c.maxDivisor??9));
      assert.ok(q.answer>=(c.minQuotient??2)&&q.answer<=(c.maxQuotient??9));
      break;
    case "missingAddend":{
      const total=Number(q.display.match(/= (\d+)$/)?.[1]);
      assert.equal(q.answer+q.b,total);
      assert.ok(q.answer>=(c.min??1)&&q.answer<=(c.max??10));
      assert.ok(q.b>=(c.min??1)&&q.b<=(c.max??10));
      assert.ok(total<=(c.maxTotal??20));
      break;
    }
    case "missingSubtrahend":{
      const m=q.display.match(/^(\d+) − □ = (\d+)$/);
      assert.ok(m);
      assert.equal(Number(m[1])-q.answer,Number(m[2]));
      assert.ok(q.answer>=(c.minMissing??1)&&q.answer<=(c.maxMissing??9));
      assert.ok(Number(m[2])>=(c.minResult??1)&&Number(m[2])<=(c.maxResult??9));
      break;
    }
    case "missingFactor":{
      const total=Number(q.display.match(/= (\d+)$/)?.[1]);
      assert.equal(q.answer*q.b,total);
      assert.ok(q.answer>=(c.min??2)&&q.answer<=(c.max??9));
      assert.ok(q.b>=(c.min??2)&&q.b<=(c.max??9));
      break;
    }
    case "missingDivisor":{
      const quotient=Number(q.display.match(/= (\d+)$/)?.[1]);
      assert.ok(q.answer>0);
      assert.equal(q.a/q.answer,quotient);
      assert.ok(q.answer>=(c.min??2)&&q.answer<=(c.max??9));
      break;
    }
    case "decimalAddition":
    case "decimalSubtraction":
    case "decimalMultiplication":
    case "decimalDivision":{
      const m=q.display.match(/^([\d.]+)\s*([+−×÷])\s*([\d.]+)$/);
      assert.ok(m,"decimal display parse");
      const x=Number(m[1]),y=Number(m[3]);
      const expected=m[2]==="+"?x+y:m[2]==="−"?x-y:m[2]==="×"?x*y:x/y;
      assert.ok(near(expected,q.answer),`decimal mismatch ${q.display} => ${q.answer} expected ${expected}`);
      if(unit.generator==="decimalSubtraction") assert.ok(q.answer>=0);
      break;
    }
    case "fractionAdd":
    case "fractionSub":
    case "fractionMul":
    case "fractionDiv":
    case "fractionMulInt":
    case "fractionDivInt":{
      assert.equal(q.answerFormat,"pair");
      const m=q.display.match(/^(\d+)\/(\d+)\s*([+−×÷])\s*(?:(\d+)\/(\d+)|(\d+))$/);
      assert.ok(m,"fraction display parse");
      const n1=+m[1],d1=+m[2],n2=m[4]?+m[4]:+m[6],d2=m[5]?+m[5]:1;
      let n,d;
      if(m[3]==="+"){n=n1*d2+n2*d1;d=d1*d2;}
      else if(m[3]==="−"){n=n1*d2-n2*d1;d=d1*d2;}
      else if(m[3]==="×"){n=n1*n2;d=d1*d2;}
      else {n=n1*d2;d=d1*n2;}
      const g=gcd(n,d);
      assert.equal(n/g,q.answer);
      assert.equal(d/g,q.pairAnswer);
      assert.ok(d1>=(c.minDenominator??2)&&d1<=(c.maxDenominator??12));
      if(m[4]) assert.ok(d2>=(c.minDenominator??2)&&d2<=(c.maxDenominator??12));
      if(c.sameDenominator===true) assert.equal(d1,d2);
      if(c.sameDenominator===false) assert.notEqual(d1,d2);
      break;
    }
    default: assert.fail("No audit rule for generator: "+unit.generator);
  }
}

assert.equal(units.length,58,"Expected 58 configured learning units");
const iterations=1000;
let checked=0;
for(const unit of units){
  for(let i=0;i<iterations;i++){
    const q=generateQuestion(unit);
    try { verify(unit,q); }
    catch(error) { error.message=`[${unit.id}] sample ${i+1}: ${error.message}`; throw error; }
    checked++;
  }
}
console.log(`PASS: ${units.length} units, ${checked} generated questions verified (${iterations} per unit).`);
