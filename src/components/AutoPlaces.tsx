// 위치 한 번에 채우기: 장소 이름은 있는데 위치(좌표)가 없는 일정을 자동으로 찾아 보여 주고, 맞는 것만 체크해서 저장합니다.
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Check, LoaderCircle, Search } from 'lucide-react'
import { api } from '../lib/api'
import { saveItem } from '../lib/db'
import { useTrip } from '../lib/trip'
import type { Item, Place } from '../lib/types'
import { Btn, Progress, Sheet, cx } from './ui'
import { PlacePicker } from './PlacePicker'

type Found = { key: string; name: string; city: string; plans: Item<'plan'>[]; result?: Place | null; ok: boolean }

/** 위치를 찾아야 하는 일정을 장소 이름별로 묶습니다 (도시 이름만 적힌 건 제외) */
export function usePlacesToFind(plans: Item<'plan'>[] | undefined) {
  const { trip, cityOf } = useTrip()
  return useMemo(() => {
    const cities = new Set([...(trip.data.cities ?? []), ...Object.values(trip.data.dayCities ?? {})].map((c) => c.trim()))
    const map = new Map<string, Found>()
    for (const p of plans ?? []) {
      const pl = p.data.place
      const name = pl?.name?.trim()
      if (!name || pl?.lat != null || cities.has(name)) continue
      const city = cityOf(p.data.date)
      const key = `${name}|${city}`
      const f = map.get(key) ?? { key, name, city, plans: [], ok: false }
      f.plans.push(p)
      map.set(key, f)
    }
    return [...map.values()]
  }, [plans, trip, cityOf])
}

export function AutoPlacesSheet({ open, onClose, targets }: { open: boolean; onClose: () => void; targets: Found[] }) {
  const { tripId } = useTrip()
  const [rows, setRows] = useState<Found[]>([])
  const [done, setDone] = useState(0)
  const [running, setRunning] = useState(false)
  const [saving, setSaving] = useState(false)
  const [pick, setPick] = useState<Found | null>(null)
  const started = useRef(false)

  useEffect(() => {
    if (!open) {
      started.current = false
      return
    }
    if (started.current) return
    started.current = true
    const list: Found[] = targets.map((t) => ({ ...t, result: undefined, ok: false }))
    setRows(list)
    setDone(0)
    setRunning(true)
    ;(async () => {
      const cityPos = new Map<string, { lat: number; lng: number } | null>()
      const posOf = async (city: string) => {
        if (!city) return null
        if (!cityPos.has(city)) {
          const r = await api<{ places: Place[] }>(`/api/places?q=${encodeURIComponent(city)}`).catch(() => ({ places: [] as Place[] }))
          const p = r.places.find((x) => x.lat != null)
          cityPos.set(city, p ? { lat: p.lat!, lng: p.lng! } : null)
        }
        return cityPos.get(city) ?? null
      }
      for (let i = 0; i < list.length; i++) {
        const f = list[i]
        const near = await posOf(f.city)
        const b = near ? `&lat=${near.lat}&lon=${near.lng}` : ''
        const r = await api<{ places: Place[] }>(`/api/places?q=${encodeURIComponent(f.name)}${b}`).catch(() => ({ places: [] as Place[] }))
        let best = r.places.find((x) => x.lat != null) ?? null
        // 도시에서 60km 넘게 떨어진 결과는 엉뚱한 곳일 수 있어 체크를 꺼 둡니다
        const far = best && near ? Math.hypot(best.lat! - near.lat, (best.lng! - near.lng) * Math.cos((near.lat * Math.PI) / 180)) * 111 > 60 : false
        if (!best && f.city) {
          const r2 = await api<{ places: Place[] }>(`/api/places?q=${encodeURIComponent(`${f.name} ${f.city}`)}${b}`).catch(() => ({ places: [] as Place[] }))
          best = r2.places.find((x) => x.lat != null) ?? null
        }
        list[i] = { ...f, result: best, ok: Boolean(best) && !far }
        setRows([...list])
        setDone(i + 1)
      }
      setRunning(false)
    })()
  }, [open, targets])

  const checked = rows.filter((r) => r.ok && r.result)
  const save = async () => {
    setSaving(true)
    try {
      let n = 0
      for (const f of checked) {
        for (const p of f.plans) {
          const place: Place = { ...p.data.place, name: f.name, address: f.result!.address, lat: f.result!.lat, lng: f.result!.lng }
          if (!place.url && f.result!.url) place.url = f.result!.url
          await saveItem('plan', tripId, { ...p.data, place }, p.id)
          n++
        }
      }
      toast.success(`${checked.length}곳 위치를 넣었어요 (일정 ${n}개)`)
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="위치 한 번에 찾기"
      full
      footer={
        <Btn block loading={saving} disabled={running || !checked.length} onClick={save} className="mb-3">
          {running ? `찾는 중… ${done}/${rows.length}` : `체크한 ${checked.length}곳 저장`}
        </Btn>
      }
    >
      <p className="mb-3 text-[14px] leading-snug text-sub">
        장소 이름으로 위치를 찾았어요. <b className="text-ink">맞는 것만 체크</b>해서 저장하세요. 틀린 건 눌러서 직접 고를 수 있어요. 도시 이름만 적힌 일정(예: "피렌체")은 건너뛰어요.
      </p>
      {running && <Progress value={rows.length ? done / rows.length : 0} className="mb-3" />}
      <ul className="overflow-hidden rounded-2xl bg-card2 ring-1 ring-line">
        {rows.map((f) => (
          <li key={f.key} className="flex items-center gap-3 border-b border-line px-3 py-3 last:border-0">
            <button
              aria-label="맞아요"
              disabled={!f.result}
              onClick={() => setRows((rs) => rs.map((r) => (r.key === f.key ? { ...r, ok: !r.ok } : r)))}
              className={cx('press grid size-7 shrink-0 place-items-center rounded-lg border-2 disabled:opacity-30', f.ok ? 'border-ok bg-ok text-white' : 'border-line bg-card')}
            >
              {f.ok && <Check className="size-4" strokeWidth={3} />}
            </button>
            <button className="min-w-0 flex-1 text-left" onClick={() => setPick(f)}>
              <b className="block truncate text-[15px]">{f.name}</b>
              <span className="block truncate text-[12.5px] text-sub">
                {f.result === undefined ? (
                  <span className="inline-flex items-center gap-1">
                    <LoaderCircle className="size-3 animate-spin" /> 찾는 중
                  </span>
                ) : f.result ? (
                  `${f.result.name}${f.result.address ? ' · ' + f.result.address : ''}`
                ) : (
                  '못 찾았어요 · 눌러서 직접 찾기'
                )}
              </span>
              <span className="text-[11.5px] text-faint">
                {f.city && `${f.city} · `}일정 {f.plans.length}개{f.result && !f.ok ? ' · 멀리 떨어진 결과라 확인 필요' : ''}
              </span>
            </button>
            <Search className="size-4 shrink-0 text-faint" />
          </li>
        ))}
      </ul>
      <PlacePicker
        open={!!pick}
        initial={pick?.name}
        onClose={() => setPick(null)}
        onPick={(p) => {
          setRows((rs) => rs.map((r) => (r.key === pick?.key ? { ...r, result: p, ok: true } : r)))
          setPick(null)
        }}
      />
    </Sheet>
  )
}
