// 지도 그림(타일) 설정.
// CARTO 지도는 2026년부터 키가 있어야 그림이 나옵니다. 서버 변수 CARTO_KEY 가 있으면 CARTO(예쁜 지도 + 미리 받기),
// 없으면 OpenStreetMap 기본 지도(키 없이 됨, 대신 한꺼번에 미리 받기는 OSM 이용 규칙상 하지 않음)를 씁니다.
import { useEffect } from 'react'
import { setMeta, useMeta } from './db'

type Cfg = { cartoKey: string | null }

export type Tiles = {
  url: string
  subdomains: string
  maxZoom: number
  attribution: string
  canPrefetch: boolean
  tileUrl: (z: number, x: number, y: number, retina: boolean) => string
}

export function useTiles(): Tiles {
  const cfg = useMeta<Cfg>('tile-config')
  useEffect(() => {
    if (!navigator.onLine) return
    fetch('/api/config', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: Cfg | null) => {
        if (j && (j.cartoKey ?? null) !== (cfg?.cartoKey ?? null)) void setMeta('tile-config', { cartoKey: j.cartoKey ?? null })
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const key = cfg?.cartoKey
  if (key) {
    const q = `?key=${encodeURIComponent(key)}`
    return {
      url: `https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png${q}`,
      subdomains: 'abcd',
      maxZoom: 20,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; <a href="https://carto.com/">CARTO</a>',
      canPrefetch: true,
      // Leaflet과 같은 규칙으로 서버를 골라야 같은 주소로 저장됨
      tileUrl: (z, x, y, retina) => `https://${'abcd'[Math.abs(x + y) % 4]}.basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${y}${retina ? '@2x' : ''}.png${q}`,
    }
  }
  return {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    subdomains: 'abc',
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    canPrefetch: false,
    tileUrl: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
  }
}
