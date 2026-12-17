// 인터넷에서 가져오는 정보: 환율(우리 서버 경유)과 날씨(open-meteo). 받아 온 값은 휴대폰에 저장해 두고 오프라인에서도 씁니다.
import { useEffect } from 'react'
import { getMeta, setMeta, useMeta } from './db'
import type { Item } from './types'

type Fx = { base: string; at: number; rates: Record<string, number> }

export function useFx(base = 'EUR') {
  const fx = useMeta<Fx>(`fx:${base}`)
  useEffect(() => {
    // 국내여행(원화)은 환율이 필요 없어요
    if (base === 'KRW' || !navigator.onLine) return
    if (fx && Date.now() - fx.at < 6 * 3600_000) return
    fetch(`/api/fx?base=${base}`, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: Fx | null) => j?.rates && setMeta(`fx:${base}`, { base, at: j.at, rates: j.rates }))
      .catch(() => {})
  }, [base, fx])
  return fx
}

/** amount(currency) → 원화. 환율을 모르면 undefined */
export function toKrw(amount: number, currency: string, fx?: Fx) {
  if (currency === 'KRW') return amount
  if (!fx) return undefined
  if (currency === fx.base) return fx.rates.KRW ? amount * fx.rates.KRW : undefined
  const viaBase = fx.rates[currency]
  return viaBase && fx.rates.KRW ? (amount / viaBase) * fx.rates.KRW : undefined
}

export type DayWeather = { date: string; code: number; max: number; min: number; rain: number }
type WeatherCache = { at: number; days: DayWeather[] }

export function useWeather(key: string, point?: { lat: number; lng: number }) {
  const cache = useMeta<WeatherCache>(`wx:${key}`)
  useEffect(() => {
    if (!point || !navigator.onLine) return
    if (cache && Date.now() - cache.at < 3 * 3600_000) return
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${point.lat.toFixed(3)}&longitude=${point.lng.toFixed(3)}` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=16`
    fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!j?.daily) return
        const d = j.daily
        const days: DayWeather[] = d.time.map((date: string, i: number) => ({
          date,
          code: d.weather_code[i],
          max: Math.round(d.temperature_2m_max[i]),
          min: Math.round(d.temperature_2m_min[i]),
          rain: d.precipitation_probability_max?.[i] ?? 0,
        }))
        return setMeta(`wx:${key}`, { at: Date.now(), days })
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, point?.lat, point?.lng, cache?.at])
  return cache?.days
}

export function weatherLabel(code: number): { emoji: string; text: string } {
  if (code === 0) return { emoji: '☀️', text: '맑음' }
  if (code <= 2) return { emoji: '🌤️', text: '구름 조금' }
  if (code === 3) return { emoji: '☁️', text: '흐림' }
  if (code <= 48) return { emoji: '🌫️', text: '안개' }
  if (code <= 57) return { emoji: '🌦️', text: '이슬비' }
  if (code <= 67) return { emoji: '🌧️', text: '비' }
  if (code <= 77) return { emoji: '🌨️', text: '눈' }
  if (code <= 82) return { emoji: '🌧️', text: '소나기' }
  if (code <= 86) return { emoji: '🌨️', text: '눈보라' }
  return { emoji: '⛈️', text: '뇌우' }
}

/** 도시 중심 좌표: 그 도시에서 하는 일정들의 위치 평균 */
export function cityCenter(plans: Item<'plan'>[] | undefined, dates: string[]) {
  const set = new Set(dates)
  const pts = (plans ?? []).filter((p) => set.has(p.data.date) && p.data.place?.lat != null && p.data.place?.lng != null)
  if (!pts.length) return undefined
  // 이동 일정(공항 등)이 평균을 흐리지 않게 가운데 값(중앙값)을 씁니다
  const med = (a: number[]) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)]
  return { lat: med(pts.map((p) => p.data.place!.lat!)), lng: med(pts.map((p) => p.data.place!.lng!)) }
}

export async function cachedFxRate(base: string) {
  return getMeta<Fx>(`fx:${base}`)
}
