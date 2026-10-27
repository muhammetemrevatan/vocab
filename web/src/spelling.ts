export function isLikelyWordTypo(expected: string, given: string): boolean {
  const target = expected.trim().toLowerCase();
  const answer = given.trim().toLowerCase();
  if (
    target.length < 5 ||
    !/^[a-z]+$/.test(target) ||
    !/^[a-z]+$/.test(answer) ||
    target === answer ||
    Math.abs(target.length - answer.length) > 1
  )
    return false;
  if (target.length === answer.length) {
    const differences: number[] = [];
    for (let index = 0; index < target.length; index++) {
      if (target[index] !== answer[index]) differences.push(index);
      if (differences.length > 2) return false;
    }
    if (differences.length === 1) return true;
    const [first, second] = differences;
    return (
      first !== undefined &&
      second === first + 1 &&
      target[first] === answer[second] &&
      target[second] === answer[first]
    );
  }
  const shorter = target.length < answer.length ? target : answer;
  const longer = target.length < answer.length ? answer : target;
  let index = 0;
  while (index < shorter.length && shorter[index] === longer[index]) index++;
  return shorter.slice(index) === longer.slice(index + 1);
}
