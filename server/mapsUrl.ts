// 구글맵 주소에서 장소 이름·좌표 읽기 (서버 /api/resolve 에서 사용)
export type ParsedPlace = { name?: string; lat?: number; lng?: number }

/** + 는 공백, %XX 는 글자로. 깨진 %(예: "100%")가 있어도 에러 없이 그 부분만 원문 그대로 둠 */
export function safeDecode(s: string): string {
  const plus = s.replace(/\+/g, ' ')
  try {
    return decodeURIComponent(plus)
  } catch {
    // 정상적인 %XX 덩어리만 풀고 나머지는 그대로
    return plus.replace(/(?:%[0-9a-fA-F]{2})+/g, (m) => {
      try {
        return decodeURIComponent(m)
      } catch {
        return m
      }
    })
  }
}

const num = (x: string | undefined | null) => (x == null || x === '' ? undefined : Number(x))

export function parseGoogleUrl(u: string): ParsedPlace {
  let url = u
  try {
    const parsed = new URL(u)
    if (parsed.hostname.startsWith('consent.')) url = parsed.searchParams.get('continue') || u
  } catch {
    /* 주소 모양이 아니면 그대로 */
  }
  const out: ParsedPlace = {}
  // /maps/place/이름/ — 이름 안의 %2F(슬래시)·%2C 같은 것도 이름 그대로 보존
  const name = /\/maps\/place\/([^/@?]+)/.exec(url)
  if (name) {
    const n = safeDecode(name[1]).trim()
    // 좌표만 들어 있는 경우(/place/37.5,127.0)는 이름이 아님
    if (n && !/^-?\d+(\.\d+)?,\s*-?\d+(\.\d+)?$/.test(n)) out.name = n
  }
  // 좌표: 장소 핀의 정확한 값(!3d 위도 !4d 경도) > 화면 중심(@위도,경도)
  const precise = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(url)
  const at = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(url)
  const m = precise || at
  if (m) {
    out.lat = num(m[1])
    out.lng = num(m[2])
  }
  try {
    const sp = new URL(url).searchParams
    const q = sp.get('q') || sp.get('query') || sp.get('destination')
    if (q) {
      const ll = /^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/.exec(q.trim())
      if (ll && out.lat == null) {
        out.lat = Number(ll[1])
        out.lng = Number(ll[2])
      } else if (!ll && !out.name) out.name = q.trim()
    }
    const c = sp.get('ll') || sp.get('center')
    const cl = c && /^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)$/.exec(c.trim())
    if (cl && out.lat == null) {
      out.lat = Number(cl[1])
      out.lng = Number(cl[2])
    }
  } catch {
    /* 무시 */
  }
  return out
}
