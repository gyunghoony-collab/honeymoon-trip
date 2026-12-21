// 장소 고르기: 이름으로 검색하거나, 구글맵에서 "공유 → 링크 복사"한 것을 붙여 넣으면 위치를 찾아 줍니다.
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ClipboardPaste, ExternalLink, Link, LoaderCircle, MapPin, Pencil, Search } from 'lucide-react'
import { api } from '../lib/api'
import { useBackHandler } from '../lib/back'
import type { Place } from '../lib/types'
import { IconBtn } from './ui'

export function PlacePicker({
  open, onClose, onPick, initial = '', bias,
}: { open: boolean; onClose: () => void; onPick: (p: Place) => void; initial?: string; bias?: { lat: number; lng: number } }) {
  useBackHandler(open, onClose)
  if (!open) return null
  return <PickerBody onClose={onClose} onPick={onPick} initial={initial} bias={bias} />
}

function PickerBody({ onClose, onPick, initial, bias }: { onClose: () => void; onPick: (p: Place) => void; initial: string; bias?: { lat: number; lng: number } }) {
  const [q, setQ] = useState(initial)
  const [results, setResults] = useState<Place[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const isLink = /https?:\/\//.test(q)
  const offline = !navigator.onLine
  const [linkBusy, setLinkBusy] = useState(false) // 링크에서 이름·위치를 읽는 중

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    setError('')
    if (isLink || q.trim().length < 2 || offline) return setResults([])
    const ctrl = new AbortController()
    const t = setTimeout(async () => {
      setLoading(true)
      try {
        const b = bias ? `&lat=${bias.lat}&lon=${bias.lng}` : ''
        const res = await fetch(`/api/places?q=${encodeURIComponent(q.trim())}${b}`, { signal: ctrl.signal, credentials: 'same-origin' })
        const j = (await res.json()) as { places: Place[] }
        setResults(j.places ?? [])
        if (!j.places?.length) setError('검색 결과가 없어요. 영어나 현지 이름(예: Uffizi)으로도 찾아 보세요.')
      } catch {
        /* 취소됨 */
      } finally {
        setLoading(false)
      }
    }, 350)
    return () => {
      clearTimeout(t)
      ctrl.abort()
    }
  }, [q, isLink, offline, bias])

  const resolveLink = async (text = q) => {
    if (linkBusy) return
    setLoading(true)
    setLinkBusy(true)
    setError('')
    try {
      const { place } = await api<{ place: Place }>('/api/resolve', { body: { text } })
      onPick(place)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : '링크를 읽지 못했어요.')
    } finally {
      setLoading(false)
      setLinkBusy(false)
    }
  }

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (text) {
        setQ(text)
        if (/https?:\/\//.test(text)) void resolveLink(text)
      }
    } catch {
      setError('붙여넣기 권한이 없어요. 입력칸을 길게 눌러 붙여 넣어 주세요.')
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-bg fade-up">
      <div className="pt-safe shrink-0 border-b border-line bg-card">
        <div className="mx-auto flex max-w-xl items-center gap-1 px-2 py-2">
          <IconBtn icon={ChevronLeft} label="뒤로" onClick={onClose} />
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-faint" />
            <input
              ref={inputRef}
              className="field !pl-11"
              placeholder="장소 이름 또는 구글맵 링크"
              value={q}
              readOnly={linkBusy}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && isLink && resolveLink()}
              enterKeyHint="search"
            />
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-xl p-3">
          {offline && <p className="mb-3 rounded-2xl bg-warn-soft p-3 text-[14px] text-warn">인터넷이 없어서 검색할 수 없어요. 이름만 적어 두고 나중에 위치를 넣어도 돼요.</p>}

          {isLink ? (
            <div className="overflow-hidden rounded-2xl bg-card shadow-card">
              <button onClick={() => resolveLink()} disabled={linkBusy} className="press flex w-full items-center gap-3 p-4 text-left disabled:opacity-100">
                <Link className="size-5 text-accent" />
                <span className="flex-1">
                  <b className="block">{linkBusy ? '링크에서 장소를 읽는 중이에요…' : '이 링크의 장소 가져오기'}</b>
                  {linkBusy && <span className="block text-[13px] text-sub">이름과 위치가 정해지면 자동으로 닫혀요. 잠깐만 기다려 주세요 (최대 10초쯤)</span>}
                </span>
                {linkBusy && <LoaderCircle className="size-5 animate-spin text-accent" />}
              </button>
              {linkBusy && <div className="h-1 animate-pulse bg-accent" />}
            </div>
          ) : (
            <>
              {q.trim() && !linkBusy && (
                <button
                  onClick={() => {
                    onPick({ name: q.trim() })
                    onClose()
                  }}
                  className="press mb-2 flex w-full items-center gap-3 rounded-2xl p-3 text-left"
                >
                  <Pencil className="size-5 text-faint" />
                  <span className="flex-1">
                    <b>“{q.trim()}”</b> 이름만 쓰기 <span className="text-[13px] text-faint">(위치 없이)</span>
                  </span>
                </button>
              )}
              {loading && <LoaderCircle className="mx-auto my-6 size-6 animate-spin text-faint" />}
              <ul className="overflow-hidden rounded-2xl bg-card shadow-card empty:hidden">
                {results.map((p, i) => (
                  <li key={i} className="border-b border-line last:border-0">
                    <button
                      onClick={() => {
                        onPick(p)
                        onClose()
                      }}
                      className="flex w-full items-start gap-3 px-4 py-3.5 text-left active:bg-card2"
                    >
                      <MapPin className="mt-0.5 size-5 shrink-0 text-accent" />
                      <span className="min-w-0">
                        <span className="block font-semibold">{p.name}</span>
                        {p.address && <span className="block text-[14px] text-sub">{p.address}</span>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {error && <p className="mt-3 px-2 text-[14px] text-sub">{error}</p>}

          <div className="mt-6 space-y-2">
            <button onClick={paste} disabled={linkBusy} className="press flex w-full items-center gap-3 rounded-2xl border border-line bg-card p-4 text-left">
              <ClipboardPaste className="size-5 text-accent" />
              <span>
                <b className="block">복사한 구글맵 링크 붙여넣기</b>
                <span className="text-[13px] text-sub">구글맵 → 장소 → 공유 → 링크 복사</span>
              </span>
            </button>
            <a
              href={`https://www.google.com/maps/search/${encodeURIComponent(q.trim())}`}
              target="_blank"
              rel="noreferrer"
              className="press flex w-full items-center gap-3 rounded-2xl border border-line bg-card p-4"
            >
              <ExternalLink className="size-5 text-accent" />
              <span>
                <b className="block">구글맵에서 찾아보기</b>
                <span className="text-[13px] text-sub">찾은 뒤 “공유 → Two Tickets”을 누르면 바로 들어와요</span>
              </span>
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}
