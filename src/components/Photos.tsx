// 사진·PDF 첨부: 작은 미리보기 줄 + 크게 보기(두 손가락 확대, 두 번 눌러 확대)
import { useEffect, useRef, useState, type PointerEvent as RPE } from 'react'
import { ChevronLeft, ChevronRight, FileText, ImagePlus, LoaderCircle, Trash2, X } from 'lucide-react'
import { useBackHandler } from '../lib/back'
import { putBlob, useBlobUrl } from '../lib/db'
import { compressImage, pickFiles } from '../lib/photo'
import { toast } from 'sonner'
import { cx } from './ui'

export function Thumb({ id, onClick, size = 72, className }: { id: string; onClick?: () => void; size?: number; className?: string }) {
  const { url, mime } = useBlobUrl(id)
  const isPdf = mime === 'application/pdf'
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ width: size, height: size }}
      className={cx('press relative shrink-0 overflow-hidden rounded-2xl bg-card2 ring-1 ring-line', className)}
    >
      {isPdf ? (
        <span className="grid h-full place-items-center text-sub">
          <FileText className="size-7" />
          <span className="text-[11px] font-bold">PDF</span>
        </span>
      ) : url ? (
        <img src={url} alt="" className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <span className="grid h-full place-items-center text-[11px] text-faint">오프라인</span>
      )}
    </button>
  )
}

/** 편집 화면용: 사진 추가·삭제 */
export function PhotoEditor({ value, onChange, label = '사진·바우처' }: { value: string[]; onChange: (v: string[]) => void; label?: string }) {
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState<number | null>(null)
  const add = async () => {
    const files = await pickFiles()
    if (!files.length) return
    setBusy(true)
    try {
      const ids: string[] = []
      for (const f of files) {
        if (f.size > 12 * 1024 * 1024 && !f.type.startsWith('image/')) {
          toast.error(`${f.name}: 12MB보다 큰 파일은 올릴 수 없어요.`)
          continue
        }
        ids.push(await putBlob(await compressImage(f)))
      }
      onChange([...value, ...ids])
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mb-4">
      <span className="mb-1.5 block text-[14px] font-semibold text-sub">{label}</span>
      <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
        {value.map((id, i) => (
          <div key={id} className="relative">
            <Thumb id={id} onClick={() => setView(i)} />
            <button
              type="button"
              aria-label="사진 빼기"
              onClick={() => onChange(value.filter((x) => x !== id))}
              className="absolute -top-1.5 -right-1.5 grid size-7 place-items-center rounded-full bg-ink text-bg shadow"
            >
              <X className="size-4" />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={add}
          className="press grid size-[72px] shrink-0 place-items-center rounded-2xl border-2 border-dashed border-line text-faint"
        >
          {busy ? <LoaderCircle className="size-6 animate-spin" /> : <ImagePlus className="size-6" />}
        </button>
      </div>
      <PhotoViewer ids={value} index={view} onClose={() => setView(null)} />
    </div>
  )
}

/** 크게 보기 */
export function PhotoViewer({ ids, index, onClose, onDelete }: { ids: string[]; index: number | null; onClose: () => void; onDelete?: (id: string) => void }) {
  const open = index != null && ids.length > 0
  useBackHandler(open, onClose)
  const [i, setI] = useState(index ?? 0)
  useEffect(() => {
    if (index != null) setI(index)
  }, [index])
  if (!open) return null
  const cur = Math.min(i, ids.length - 1)
  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-black text-white">
      <div className="pt-safe flex shrink-0 items-center justify-between px-2 py-1">
        <button aria-label="닫기" onClick={onClose} className="grid size-12 place-items-center">
          <X className="size-6" />
        </button>
        <span className="text-[15px] tabular">
          {cur + 1} / {ids.length}
        </span>
        {onDelete ? (
          <button aria-label="삭제" onClick={() => onDelete(ids[cur])} className="grid size-12 place-items-center">
            <Trash2 className="size-5" />
          </button>
        ) : (
          <span className="size-12" />
        )}
      </div>
      <div className="relative min-h-0 flex-1">
        <ZoomItem key={ids[cur]} id={ids[cur]} />
        {cur > 0 && (
          <button aria-label="이전" onClick={() => setI(cur - 1)} className="absolute top-1/2 left-1 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-black/40">
            <ChevronLeft className="size-7" />
          </button>
        )}
        {cur < ids.length - 1 && (
          <button aria-label="다음" onClick={() => setI(cur + 1)} className="absolute top-1/2 right-1 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-black/40">
            <ChevronRight className="size-7" />
          </button>
        )}
      </div>
      <p className="pb-safe shrink-0 pt-2 text-center text-[13px] text-white/60">두 손가락으로 벌리거나 두 번 누르면 확대돼요</p>
    </div>
  )
}

function ZoomItem({ id }: { id: string }) {
  const { url, mime } = useBlobUrl(id)
  const [t, setT] = useState({ s: 1, x: 0, y: 0 })
  const pts = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{ d: number; s: number; mx: number; my: number; x: number; y: number } | null>(null)
  const lastTap = useRef(0)

  if (mime === 'application/pdf') {
    return (
      <div className="grid h-full place-items-center p-6 text-center">
        <div>
          <FileText className="mx-auto mb-3 size-14" />
          <p className="mb-4">PDF 파일이에요</p>
          {url && (
            <a href={url} target="_blank" rel="noreferrer" className="inline-block rounded-2xl bg-white px-5 py-3 font-semibold text-black">
              PDF 열기
            </a>
          )}
        </div>
      </div>
    )
  }

  const down = (e: RPE) => {
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const now = Date.now()
    if (pts.current.size === 1 && now - lastTap.current < 280) {
      setT((p) => (p.s > 1 ? { s: 1, x: 0, y: 0 } : { s: 2.5, x: 0, y: 0 }))
      lastTap.current = 0
      return
    }
    lastTap.current = now
    start()
  }
  const start = () => {
    const ps = [...pts.current.values()]
    const mx = ps.reduce((a, p) => a + p.x, 0) / ps.length
    const my = ps.reduce((a, p) => a + p.y, 0) / ps.length
    const d = ps.length > 1 ? Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) : 0
    gesture.current = { d, s: t.s, mx, my, x: t.x, y: t.y }
  }
  const move = (e: RPE) => {
    if (!pts.current.has(e.pointerId) || !gesture.current) return
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const g = gesture.current
    const ps = [...pts.current.values()]
    const mx = ps.reduce((a, p) => a + p.x, 0) / ps.length
    const my = ps.reduce((a, p) => a + p.y, 0) / ps.length
    let s = g.s
    if (ps.length > 1 && g.d > 0) s = Math.min(6, Math.max(1, (g.s * Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y)) / g.d))
    if (s === 1 && ps.length === 1 && g.s === 1) return
    setT({ s, x: g.x + (mx - g.mx), y: g.y + (my - g.my) })
  }
  const up = (e: RPE) => {
    pts.current.delete(e.pointerId)
    if (pts.current.size) start()
    else {
      gesture.current = null
      setT((p) => (p.s <= 1.02 ? { s: 1, x: 0, y: 0 } : p))
    }
  }

  return (
    <div
      className="h-full w-full touch-none overflow-hidden"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      {url ? (
        <img
          src={url}
          alt=""
          draggable={false}
          className="h-full w-full object-contain select-none"
          style={{ transform: `translate(${t.x}px, ${t.y}px) scale(${t.s})`, transition: gesture.current ? 'none' : 'transform 0.2s' }}
        />
      ) : (
        <p className="grid h-full place-items-center text-white/70">인터넷이 연결되면 보여요</p>
      )}
    </div>
  )
}
