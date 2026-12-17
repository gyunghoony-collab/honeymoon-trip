// 안드로이드 앱 업데이트 확인.
// 앱(APK)은 열 때 주소에 ?appv=설치된버전 을 붙여 줍니다. 서버의 /api/app/latest 와 비교해 새 버전이면 알려요.
// 실제 받기·설치는 안드로이드 쪽 업데이트 창(UpdateActivity)이 합니다.
import { useSyncExternalStore } from 'react'
import { compareVersions } from './version'

export type Latest = { versionName: string; versionCode: number; notes: string[]; size: number; sha256?: string; url: string; publishedAt?: string }
export type UpdateState = {
  installed: string | null // 이 폰에 설치된 앱 버전 (웹으로 보면 null)
  inApp: boolean // 안드로이드 앱 안에서 열렸는지
  latest: Latest | null
  available: boolean
  dialog: boolean // 가운데 팝업
  banner: boolean // [나중에] 뒤 위쪽 띠
}

const LS_V = 'hm-appv'
const LS_INAPP = 'hm-inapp'
const read = (k: string) => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v)
  } catch {
    /* 저장 못 해도 이번 실행엔 문제 없음 */
  }
}

// 처음 열 때 주소의 ?appv= 를 기억하고 주소에서는 지움
const boot = (() => {
  if (typeof location === 'undefined') return { installed: null, inApp: false }
  const url = new URL(location.href)
  const v = url.searchParams.get('appv')
  if (v) {
    write(LS_V, v)
    write(LS_INAPP, '1')
    url.searchParams.delete('appv')
    history.replaceState(history.state, '', url.pathname + url.search + url.hash)
  }
  if (document.referrer.startsWith('android-app://app.honeymoon.trip')) write(LS_INAPP, '1')
  return { installed: read(LS_V), inApp: read(LS_INAPP) === '1' }
})()

let state: UpdateState = { ...boot, latest: null, available: false, dialog: false, banner: false }
const subs = new Set<() => void>()
const set = (p: Partial<UpdateState>) => {
  state = { ...state, ...p }
  subs.forEach((f) => f())
}
export function useAppUpdate() {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => state,
  )
}

export const readUpdate = () => state

export async function fetchLatest(): Promise<Latest> {
  const r = await fetch('/api/app/latest', { cache: 'no-store' })
  if (r.status === 404) throw new Error('nofile')
  if (!r.ok) throw new Error('server')
  return (await r.json()) as Latest
}

/** 새 버전인지: 설치 버전을 알면 숫자 비교, 앱 안인데 버전을 모르면(1.1.x 이전 앱) 새 버전으로 봄 */
function isNewer(latest: Latest) {
  if (state.installed) return compareVersions(latest.versionName, state.installed) > 0
  return state.inApp
}

/** 앱을 열 때 자동 확인 (인터넷이 없거나 실패하면 조용히 넘어감) */
export async function autoCheck() {
  if (!state.inApp || !navigator.onLine) return
  try {
    const latest = await fetchLatest()
    const available = isNewer(latest)
    const snoozed = read('hm-update-later') === latest.versionName
    set({ latest, available, dialog: available && !snoozed, banner: available && snoozed })
  } catch {
    /* 조용히 */
  }
}

/** 더보기 → "새 버전 확인": 결과를 문장으로 돌려줌 */
export async function manualCheck(): Promise<{ ok: boolean; text: string }> {
  if (!navigator.onLine) return { ok: false, text: '인터넷에 연결되어 있지 않아요. 연결된 뒤 다시 눌러 주세요.' }
  let latest: Latest
  try {
    latest = await fetchLatest()
  } catch (e) {
    if (e instanceof Error && e.message === 'nofile') return { ok: false, text: '서버에 아직 버전 정보가 없어요. 잠시 뒤 다시 확인해 주세요.' }
    return { ok: false, text: '서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.' }
  }
  if (!state.inApp) {
    set({ latest })
    return { ok: true, text: `최신 앱은 v${latest.versionName}이에요. 지금은 웹으로 보고 있어서 설치된 앱 버전은 알 수 없어요.` }
  }
  const available = isNewer(latest)
  set({ latest, available, dialog: available, banner: false })
  if (!available) return { ok: true, text: `최신 버전입니다 (v${state.installed}).` }
  return { ok: true, text: `새 버전 v${latest.versionName}이 있어요.` }
}

export function later() {
  if (state.latest) write('hm-update-later', state.latest.versionName)
  set({ dialog: false, banner: true })
}
export function openDialog() {
  set({ dialog: true, banner: false })
}

/** [지금 업데이트]: 안드로이드 업데이트 창을 엶. 업데이트 기능이 없는 예전 앱(버전 모름)은 브라우저 내려받기로 대신 */
export function startUpdate() {
  const apk = location.origin + '/honeymoon-trip.apk'
  if (!state.installed) {
    location.href = apk
    return 'download'
  }
  location.href = `intent://update#Intent;scheme=honeymoontrip;package=app.honeymoon.trip;S.browser_fallback_url=${encodeURIComponent(apk)};end`
  set({ dialog: false, banner: true })
  return 'native'
}
