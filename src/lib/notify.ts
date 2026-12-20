// 알림 켜기·끄기·설정 (휴대폰 쪽). 실제 알림은 서버가 보내고, 서비스워커(public/push-sw.js)가 화면에 띄웁니다.
import { api } from './api'

export type NotifySettings = {
  dday: number[]
  ddayHour: number
  depart: 0 | 15 | 30
  plan: 0 | 15 | 30
  prep: 'off' | '1h' | '2h' | 'eve'
  booking: 0 | 60 | 120
  checkout: boolean
}
export const DEFAULT_SETTINGS: NotifySettings = { dday: [7, 3, 1, 0], ddayHour: 9, depart: 30, plan: 15, prep: 'eve', booking: 120, checkout: true }
export const DDAY_CHOICES = [14, 7, 5, 3, 1, 0]

const LOCAL = 'hm-notify-settings'
export function localSettings(): NotifySettings {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(LOCAL) || '{}') }
  } catch {
    return DEFAULT_SETTINGS
  }
}
function keepLocal(s: NotifySettings) {
  try {
    localStorage.setItem(LOCAL, JSON.stringify(s))
  } catch {}
}

export const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Seoul'

export function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

async function registration() {
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 6000))])
  if (!reg) throw new Error('앱을 한 번 닫았다가 다시 열어 주세요. (알림 준비가 아직 안 됐어요)')
  return reg
}

export async function currentSub() {
  if (!pushSupported()) return null
  const reg = await registration().catch(() => null)
  return reg ? reg.pushManager.getSubscription() : null
}

function b64ToBytes(b64: string) {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(s, (c) => c.charCodeAt(0))
}

export async function enablePush(settings: NotifySettings) {
  if (!pushSupported()) throw new Error('이 브라우저는 알림을 지원하지 않아요.')
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error('denied')
  const reg = await registration()
  const { key } = await api<{ key: string }>('/api/notify/key')
  let sub = await reg.pushManager.getSubscription()
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) })
  const r = await api<{ settings: NotifySettings }>('/api/notify/subscribe', { body: { sub: sub.toJSON(), tz: tz(), settings } })
  keepLocal(r.settings)
  return r.settings
}

export async function saveSettings(settings: NotifySettings) {
  keepLocal(settings)
  const sub = await currentSub()
  if (!sub) return settings
  const r = await api<{ settings: NotifySettings }>('/api/notify/subscribe', { body: { sub: sub.toJSON(), tz: tz(), settings } })
  return r.settings
}

export async function serverSettings(): Promise<{ on: boolean; settings: NotifySettings; tz?: string }> {
  const sub = await currentSub()
  if (!sub) return { on: false, settings: localSettings() }
  const r = await api<{ sub: { settings: NotifySettings; tz: string } | null }>('/api/notify/status', { body: { endpoint: sub.endpoint } })
  if (!r.sub) {
    // 휴대폰엔 구독이 있는데 서버에 없음(예: 서버 기록 정리) → 다시 알려 줌
    const s = await saveSettings(localSettings())
    return { on: true, settings: s, tz: tz() }
  }
  keepLocal(r.sub.settings)
  return { on: true, settings: r.sub.settings, tz: r.sub.tz }
}

export async function disablePush() {
  const sub = await currentSub()
  if (!sub) return
  await api('/api/notify/unsubscribe', { body: { endpoint: sub.endpoint } }).catch(() => {})
  await sub.unsubscribe().catch(() => {})
}

export async function sendTestPush() {
  const sub = await currentSub()
  if (!sub) throw new Error('먼저 알림을 켜 주세요.')
  await api('/api/notify/test', { body: { endpoint: sub.endpoint } })
}

/** 앱을 열 때마다 이 휴대폰의 시간대를 서버에 알림 (여행 중엔 현지 시간 기준으로 알림이 가게) */
export async function reportTimezone() {
  try {
    const sub = await currentSub()
    if (!sub || Notification.permission !== 'granted') return
    await api('/api/notify/subscribe', { body: { sub: sub.toJSON(), tz: tz() } })
  } catch {
    /* 인터넷이 없으면 다음에 */
  }
}

const TZ_NAMES: Record<string, string> = {
  'Asia/Seoul': '서울', 'Europe/Rome': '이탈리아', 'Europe/Paris': '파리', 'Europe/London': '런던', 'Europe/Madrid': '스페인',
  'Europe/Berlin': '독일', 'Europe/Amsterdam': '네덜란드', 'Europe/Zurich': '스위스', 'Asia/Tokyo': '일본',
}
export const tzLabel = (z: string) => TZ_NAMES[z] ?? z.split('/').pop()?.replace(/_/g, ' ') ?? z
