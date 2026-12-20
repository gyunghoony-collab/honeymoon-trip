// 사진·PDF 첨부: 작은 미리보기 줄 + 크게 보기(사진: 두 손가락 확대 / PDF: 앱 안 뷰어)
// PDF는 이름을 붙여 두고, 다른 앱(휴대폰 PDF 앱·PC 브라우저)으로 열거나 내려받을 수 있어요.
import { Suspense, lazy, useEffect, useRef, useState, type PointerEvent as RPE } from 'react'
import { ChevronLeft, ChevronRight, Download, ExternalLink, FileText, ImagePlus, LoaderCircle, Pencil, Trash2, X } from 'lucide-react'
import { useBackHandler } from '../lib/back'
import { putBlob, useBlobUrl } from '../lib/db'
import { compressImage, pickFiles } from '../lib/photo'
import { toast } from 'sonner'
import { cx } from './ui'

// PDF 뷰어는 처음 열 때만 불러옴 (앱 시작을 무겁게 하지 않게)
const PdfView = lazy(() => import('./PdfView'))

export type FileNames = Record<string, string>
const PDF = 'application/pdf'
const pdfName = (name?: string) => {
  const n = (name || '예약 파일').trim()
  return /\.pdf$/i.test(n) ? n : n + '.pdf'
}
const shortName = (name?: string) => (name || '').replace(/\.pdf$/i, '')

export function Thumb({ id, onClick, size = 72, className, name }: { id: string; onClick?: () => void; size?: number; className?: string; name?: string }) {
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
        <span className="flex h-full flex-col items-center justify-center gap-0.5 px-1.5 text-sub">
          <FileText className="size-7 shrink-0 text-[#c0392b]" />
          <span className="line-clamp-2 w-full text-center text-[11px] leading-tight font-bold break-all">{shortName(name) || 'PDF'}</span>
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
export function PhotoEditor({
  value, onChange, label = '사진·바우처', names, onNames,
}: { value: string[]; onChange: (v: string[]) => void; label?: string; names?: FileNames; onNames?: (n: FileNames) => void }) {
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState<number | null>(null)
  const add = async () => {
    const files = await pickFiles()
    if (!files.length) return
    setBusy(true)
    try {
      const ids: string[] = []
      const added: FileNames = {}
      for (const f of files) {
        if (f.size > 12 * 1024 * 1024 && !f.type.startsWith('image/')) {
          toast.error(`${f.name}: 12MB보다 큰 파일은 올릴 수 없어요.`)
          continue
        }
        if (!f.type.startsWith('image/') && f.type !== PDF) {
          toast.error(`${f.name}: 사진이나 PDF만 올릴 수 있어요.`)
          continue
        }
        const id = await putBlob(await compressImage(f))
        ids.push(id)
        if (f.type === PDF) added[id] = f.name
      }
      onChange([...value, ...ids])
      if (onNames && Object.keys(added).length) onNames({ ...(names ?? {}), ...added })
    } finally {
      setBusy(false)
    }
  }
  const remove = (id: string) => {
    onChange(value.filter((x) => x !== id))
    if (onNames && names?.[id]) {
      const { [id]: _gone, ...rest } = names
      onNames(rest)
    }
  }
  return (
    <div className="mb-4">
      <span className="mb-1.5 block text-[14px] font-semibold text-sub">
        {label} <span className="font-normal text-faint">(사진·PDF, 눌러서 보기·이름 바꾸기)</span>
      </span>
      <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
        {value.map((id, i) => (
          <div key={id} className="relative">
            <Thumb id={id} name={names?.[id]} onClick={() => setView(i)} />
            <button
              type="button"
              aria-label="빼기"
              onClick={() => remove(id)}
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
      <PhotoViewer
        ids={value}
        index={view}
        onClose={() => setView(null)}
        names={names}
        onRename={onNames ? (id, name) => onNames({ ...(names ?? {}), [id]: name }) : undefined}
        onDelete={(id) => {
          remove(id)
          setView(null)
        }}
      />
    </div>
  )
}

/** 크게 보기 */
export function PhotoViewer({
  ids, index, onClose, onDelete, names, onRename,
}: {
  ids: string[]
  index: number | null
  onClose: () => void
  onDelete?: (id: string) => void
  names?: FileNames
  onRename?: (id: string, name: string) => void
}) {
  const open = index != null && ids.length > 0
  useBackHandler(open, onClose)
  const [i, setI] = useState(index ?? 0)
  useEffect(() => {
    if (index != null) setI(index)
  }, [index])
  if (!open) return null
  const cur = Math.min(i, ids.length - 1)
  return <ViewerBody key={ids[cur]} ids={ids} cur={cur} setI={setI} onClose={onClose} onDelete={onDelete} name={names?.[ids[cur]]} onRename={onRename} />
}

function ViewerBody({
  ids, cur, setI, onClose, onDelete, name, onRename,
}: {
  ids: string[]
  cur: number
  setI: (n: number) => void
  onClose: () => void
  onDelete?: (id: string) => void
  name?: string
  onRename?: (id: string, name: string) => void
}) {
  const id = ids[cur]
  const { url, mime } = useBlobUrl(id)
  const isPdf = mime === PDF
  const rename = () => {
    const next = prompt('파일 이름', shortName(name))
    if (next != null && next.trim()) onRename?.(id, pdfName(next))
  }
  const del = () => {
    if (confirm(isPdf ? `"${shortName(name) || 'PDF'}" 파일을 뺄까요?` : '이 사진을 뺄까요?')) onDelete?.(id)
  }
  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-black text-white">
      <div className="pt-safe flex shrink-0 items-center justify-between px-2 py-1">
        <button aria-label="닫기" onClick={onClose} className="grid size-12 place-items-center">
          <X className="size-6" />
        </button>
        <span className="min-w-0 flex-1 truncate px-1 text-center text-[15px]">
          {isPdf && name ? `${shortName(name)} · ` : ''}
          <span className="tabular">
            {cur + 1} / {ids.length}
          </span>
        </span>
        {onDelete ? (
          <button aria-label="빼기" onClick={del} className="grid size-12 place-items-center">
            <Trash2 className="size-5" />
          </button>
        ) : (
          <span className="size-12" />
        )}
      </div>
      {isPdf && (
        <div className="flex shrink-0 gap-2 overflow-x-auto px-3 pb-2">
          <ToolBtn icon={ExternalLink} onClick={() => void openOutside(url, name)} disabled={!url}>
            다른 앱으로 열기
          </ToolBtn>
          <ToolBtn icon={Download} onClick={() => void download(id, url, name)} disabled={!url}>
            내려받기
          </ToolBtn>
          {onRename && (
            <ToolBtn icon={Pencil} onClick={rename}>
              이름 바꾸기
            </ToolBtn>
          )}
        </div>
      )}
      <div className="relative min-h-0 flex-1">
        {isPdf ? (
          url ? (
            <Suspense fallback={<p className="grid h-full place-items-center text-white/70">PDF 여는 중…</p>}>
              <PdfView url={url} />
            </Suspense>
          ) : (
            <p className="grid h-full place-items-center text-white/70">인터넷이 연결되면 보여요</p>
          )
        ) : (
          <ZoomItem id={id} />
        )}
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
      <p className="pb-safe shrink-0 pt-2 text-center text-[13px] text-white/60">
        {isPdf ? '위아래로 넘겨 보고, ＋ 로 확대해요' : '두 손가락으로 벌리거나 두 번 누르면 확대돼요'}
      </p>
    </div>
  )
}

function ZoomItem({ id }: { id: string }) {
  const { url } = useBlobUrl(id)
  const [t, setT] = useState({ s: 1, x: 0, y: 0 })
  const pts = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{ d: number; s: number; mx: number; my: number; x: number; y: number } | null>(null)
  const lastTap = useRef(0)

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

function ToolBtn({ icon: Icon, children, onClick, disabled }: { icon: typeof Download; children: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-[14px] font-semibold disabled:opacity-40">
      <Icon className="size-4" /> {children}
    </button>
  )
}

async function fileOf(url: string, name?: string) {
  const blob = await (await fetch(url, { credentials: 'same-origin' })).blob()
  return new File([blob], pdfName(name), { type: PDF })
}

/** 휴대폰: 공유 창에서 PDF 앱(드라이브 PDF 뷰어 등) 고르기 / 컴퓨터: 브라우저 새 창에서 열기 */
async function openOutside(url?: string, name?: string) {
  if (!url) return
  try {
    const touch = matchMedia('(pointer: coarse)').matches
    if (touch && navigator.canShare) {
      const file = await fileOf(url, name)
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: file.name })
        return
      }
    }
    window.open(url, '_blank', 'noopener')
  } catch (e) {
    if ((e as Error).name === 'AbortError') return // 공유 창을 그냥 닫음
    toast.error('다른 앱으로 열지 못했어요. "내려받기"를 눌러 파일로 저장해 보세요.')
  }
}

/** 기기에 파일로 저장 (안드로이드: 다운로드 폴더 → 알림에서 눌러 기본 PDF 앱으로 열기) */
async function download(id: string, url?: string, name?: string) {
  if (!url) return
  const fname = pdfName(name)
  try {
    // 인터넷이 되고 서버에 올라간 파일이면: 서버가 한글 이름을 붙여서 내려보냄
    if (navigator.onLine) {
      const head = await fetch(`/api/files/${id}`, { method: 'HEAD' }).catch(() => null)
      if (head?.ok) {
        const a = document.createElement('a')
        a.href = `/api/files/${id}?name=${encodeURIComponent(fname)}` // 이름은 서버가 붙임 (download 속성의 한글 이름은 일부 브라우저가 무시)
        document.body.appendChild(a)
        a.click()
        a.remove()
        toast.success(`${fname} 을(를) 내려받았어요`)
        return
      }
    }
    // 인터넷이 없으면 휴대폰에 저장된 파일로
    const file = await fileOf(url, name)
    const u = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = u
    a.download = file.name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(u), 60_000)
    toast.success(`${file.name} 을(를) 내려받았어요`)
  } catch {
    toast.error('내려받지 못했어요. 인터넷 연결을 확인해 주세요.')
  }
}
