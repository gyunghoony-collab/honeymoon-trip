// 앱을 열 때 주소에 붙어 온 "바로 열 것" (위젯·바로가기·알림에서 엶)
// 예: ?booking=ID → 예약 상세, ?new=1 → 경비 입력 칸, ?widget=link → 위젯 연결 창. 한 번 쓰면 사라집니다.
const params = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search)

export function takeParam(name: string): string | null {
  const v = params.get(name)
  params.delete(name)
  return v
}

/** 앱 안에서 다른 화면에 값 넘기기 (예: 환율 계산기 → 경비 입력 칸에 금액) */
export function putParam(name: string, value: string) {
  params.set(name, value)
}
