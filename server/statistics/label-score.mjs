// Calibration primitive. No production worker assumes that time-series
// labels are conditionally exchangeable merely because they pass diagnostics.
// Conditional on the fixed integer weights and the number of positive
// responses, the null law is uniform over subsets for exchangeable labels.
export function conditionalLabelScore(weights,labels){
  if(!Array.isArray(weights)||!Array.isArray(labels)||weights.length!==labels.length||
    weights.length<2||weights.length>420||weights.some(w=>!Number.isInteger(w)||w<0||w>12)||
    labels.some(label=>typeof label!=='boolean'))return null;
  const n=weights.length, count=labels.filter(Boolean).length;
  if(count===0||count===n)return 1;
  const target=weights.reduce((sum,w,i)=>sum+(labels[i]?w:0),0);
  const max=weights.reduce((sum,w)=>sum+w,0);
  const dp=Array.from({length:count+1},()=>new Float64Array(max+1));
  dp[0][0]=1;
  let until=0;
  for(let i=0;i<n;i++){
    const weight=weights[i];
    for(let k=Math.min(i+1,count);k>=1;k--){
      const current=dp[k], previous=dp[k-1];
      for(let j=0;j<=until;j++)current[j+weight]+=previous[j];
    }
    until+=weight;
  }
  let total=0,tail=0;
  for(let score=0;score<=max;score++){
    total+=dp[count][score];
    if(score>=target)tail+=dp[count][score];
  }
  // Subset counts are integer sums, represented
  // in binary64. Inflate the ratio conservatively for summation error.
  return Math.min(1,tail/total*(1+1e-10));
}
