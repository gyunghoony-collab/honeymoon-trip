// 버전 번호 비교: "1.2.10" > "1.2.9" 처럼 점으로 나눈 숫자 단위로 비교합니다.
/** a가 b보다 새 버전이면 양수, 같으면 0, 옛 버전이면 음수. 숫자가 아닌 부분은 0으로 봅니다. */
export function compareVersions(a: string, b: string): number {
  const pa = parse(a)
  const pb = parse(b)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d > 0 ? 1 : -1
  }
  return 0
}

function parse(v: string): number[] {
  return String(v ?? '')
    .trim()
    .replace(/^v/i, '')
    .split('.')
    .map((x) => {
      const n = parseInt(x, 10)
      return Number.isFinite(n) && n >= 0 ? n : 0
    })
}

/** 안드로이드 내부 번호(versionCode) 계산: 빌드 설정(android/app/build.gradle)과 같은 규칙 */
export function versionCodeOf(name: string): number {
  const [a = 0, b = 0, c = 0] = parse(name)
  return a * 10000 + b * 100 + c
}

/** 올바른 버전 형식(주.부.수, 부·수 0~99)인지 */
export function isValidVersion(name: string): boolean {
  if (!/^\d+\.\d+\.\d+$/.test(name.trim())) return false
  const [, b, c] = parse(name)
  return b <= 99 && c <= 99
}
