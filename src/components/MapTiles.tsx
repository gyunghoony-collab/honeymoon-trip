// 지도 그림 깔기 (지도 화면·일정 옆 지도·일정 상세가 함께 씀)
import { TileLayer } from 'react-leaflet'
import { useTiles } from '../lib/tiles'

export function MapTiles() {
  const tiles = useTiles()
  return (
    <TileLayer
      key={tiles.url}
      url={tiles.url}
      subdomains={tiles.subdomains}
      crossOrigin="anonymous"
      // 지도 회사가 '어느 사이트에서 온 요청인지'를 요구함 (없으면 차단)
      referrerPolicy="strict-origin-when-cross-origin"
      maxZoom={tiles.maxZoom}
      attribution={tiles.attribution}
      eventHandlers={{
        // 신호가 약해 못 받은 칸은 잠시 뒤 두 번까지 다시 받음
        tileerror: ({ tile }) => {
          const img = tile as HTMLImageElement
          const tried = Number(img.dataset.retry ?? 0)
          if (tried >= 2) return
          img.dataset.retry = String(tried + 1)
          const src = img.src
          setTimeout(() => img.isConnected && (img.src = src), 2000 * (tried + 1))
        },
      }}
    />
  )
}
