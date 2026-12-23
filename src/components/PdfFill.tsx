// 예약 고치기: PDF에서 예약번호·날짜·시간을 찾아 제안 + 못 찾으면 글자에서 직접 골라 넣기
// PDF는 휴대폰 안에서만 읽어요 (서버·다른 곳으로 보내지 않음).
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { FileSearch, LoaderCircle, Search } from 'lucide-react'
import { toast } from 'sonner'
import { db } from '../lib/db'
import { parseDate, parseTime, suggest, type Suggest } from '../lib/pdfParse'
import { shortDate } from '../lib/dates'
import { Btn, Sheet, cx } from './ui'
import type { Booking } from '../lib/types'

type Line = { page: number; text: string }
type Target = 'code' | 'title' | 'date' | 'time' | 'memo'
const TARGETS: Array<{ v: Target; label: string }> = [
  { v: 'code', label: '예약번호' },
  { v: 'title', label: '이름' },
  { v: 'date', label: '날짜' },
  { v: 'time', label: '시간' },
  { v: 'memo', label: '메모에 더하기' },
]

async function blobOf(id: string) {
  const row = await db.blobs.get(id)
  if (row?.blob) return row.blob
  const r = await fetch(`/api/files/${id}`, { credentials: 'same-origin' })
  if (!r.ok) throw new Error('파일을 받지 못했어요')
  return r.blob()
}

export function PdfFill({ files, value, range, onApply }: { files: string[]; value: Booking; range: { start: string; end: string }; onApply: (p: Partial<Booking>) => void }) {
  const mimes = useLiveQuery(() => db.blobs.bulkGet(files), [files.join()])
  const pdfs = useMemo(() => files.filter((id, i) => mimes?.[i]?.mime === 'application/pdf'), [files, mimes])
  const first = useRef<Set<string> | null>(null)
  const [lines, setLines] = useState<Line[] | null>(null)
  const [sug, setSug] = useState<Suggest | null>(null)
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(false)

  const read = async () => {
    setBusy(true)
    try {
      const { pdfLines } = await import('../lib/pdfjs')
      const files: Line[][] = []
      for (const id of pdfs) files.push(await pdfLines(await (await blobOf(id)).arrayBuffer()))
      const all = files.flat()
      setLines(all)
      setSug(suggest(files.map((f) => f.map((l) => l.text)), range))
      if (!all.length) toast('이 PDF에는 읽을 수 있는 글자가 없어요 (사진으로 된 PDF). 직접 적어 주세요.')
    } catch {
      toast.error('PDF를 읽지 못했어요.')
    } finally {
      setBusy(false)
    }
  }

  // 이번에 새로 올린 PDF면 바로 읽어서 제안
  useEffect(() => {
    if (!mimes) return
    if (!first.current) {
      first.current = new Set(pdfs)
      return
    }
    if (pdfs.some((id) => !first.current!.has(id))) {
      pdfs.forEach((id) => first.current!.add(id))
      void read()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfs.join(), mimes])

  if (!pdfs.length) return null
  const rows = sug
    ? ([
        sug.code && { k: '예약번호', v: sug.code, same: value.code === sug.code, patch: { code: sug.code } },
        sug.date && { k: '날짜', v: shortDate(sug.date), same: value.date === sug.date, patch: { date: sug.date } },
        sug.time && { k: '시간', v: sug.time, same: value.time === sug.time, patch: { time: sug.time } },
      ].filter(Boolean) as Array<{ k: string; v: string; same: boolean; patch: Partial<Booking> }>)
    : []

  return (
    <div className="-mt-1 mb-4">
      {!lines ? (
        <button type="button" onClick={read} disabled={busy} className="press flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl bg-accent-soft text-[15px] font-semibold text-accent">
          {busy ? <LoaderCircle className="size-4 animate-spin" /> : <FileSearch className="size-4" />} PDF에서 예약 정보 찾기
        </button>
      ) : (
        <div className="rounded-[18px] bg-accent-soft p-3.5">
          <p className="mb-1 font-bold text-accent">📄 {rows.length ? 'PDF에서 찾았어요' : '자동으로 못 찾았어요'}</p>
          {rows.map((r) => (
            <div key={r.k} className="flex items-center gap-2 border-t border-accent/15 py-2 first:border-0">
              <span className="w-16 text-[13px] text-sub">{r.k}</span>
              <span className="min-w-0 flex-1 truncate font-bold tabular">{r.v}</span>
              <button
                type="button"
                disabled={r.same}
                onClick={() => onApply(r.patch)}
                className="press h-8 rounded-xl bg-accent px-3 text-[13px] font-bold text-accent-ink disabled:bg-transparent disabled:text-ok"
              >
                {r.same ? '들어감 ✓' : '넣기'}
              </button>
            </div>
          ))}
          {!rows.length && <p className="text-[13.5px] text-sub">PDF 모양이 달라서 못 찾았어요. 아래에서 글자를 골라 넣어 주세요.</p>}
          <div className="mt-2 flex gap-2">
            {rows.some((r) => !r.same) && (
              <Btn small className="flex-1" onClick={() => onApply(Object.assign({}, ...rows.map((r) => r.patch)))}>
                모두 넣기
              </Btn>
            )}
            <Btn small variant="line" className="flex-[1.3]" onClick={() => setPicking(true)} disabled={!lines.length}>
              글자에서 직접 고르기
            </Btn>
          </div>
        </div>
      )}
      <PickSheet open={picking} lines={lines ?? []} onClose={() => setPicking(false)} onPick={(t, text) => onApply(apply(t, text, value))} />
    </div>
  )
}

function apply(t: Target, text: string, value: Booking): Partial<Booking> {
  const s = text.trim()
  if (t === 'date') {
    const d = parseDate(s)
    if (!d) toast.error('날짜로 읽지 못했어요. 예: 2027-01-24, 24/01/2027, 24 Jan 2027')
    return d ? { date: d } : {}
  }
  if (t === 'time') {
    const h = parseTime(s)
    if (!h) toast.error('시간으로 읽지 못했어요. 예: 10:30, 2:30 PM')
    return h ? { time: h } : {}
  }
  if (t === 'code') return { code: s.replace(/^.*?:\s*/, '').trim() || s }
  if (t === 'title') return { title: s }
  return { memo: [value.memo?.trim(), s].filter(Boolean).join('\n') }
}

function PickSheet({ open, lines, onClose, onPick }: { open: boolean; lines: Line[]; onClose: () => void; onPick: (t: Target, text: string) => void }) {
  const [q, setQ] = useState('')
  const [line, setLine] = useState<string | null>(null)
  const [part, setPart] = useState<string | null>(null)
  const [target, setTarget] = useState<Target>('code')
  const shown = q.trim() ? lines.filter((l) => l.text.toLowerCase().includes(q.trim().toLowerCase())) : lines
  const words = line ? line.split(/\s+/).filter((w) => w.replace(/[^\p{L}\p{N}]/gu, '').length) : []
  const pick = part ?? line ?? ''
  const done = () => {
    if (!pick) return
    onPick(target, pick)
    toast.success(`${TARGETS.find((x) => x.v === target)?.label}에 넣었어요`)
    setLine(null)
    setPart(null)
  }
  return (
    <Sheet open={open} onClose={onClose} title="PDF 글자에서 고르기" full>
      <div className="flex min-h-0 flex-1 flex-col">
        <label className="field mb-3 flex items-center gap-2 !py-0">
          <Search className="size-4 shrink-0 text-faint" />
          <input className="h-11 min-w-0 flex-1 bg-transparent outline-none" placeholder="찾기 (예: PNR, Booking, 예약)" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pb-2">
          {shown.map((l, i) => (
            <div key={i}>
              {(i === 0 || shown[i - 1].page !== l.page) && <p className="mt-2 mb-1 px-1 text-[12px] font-semibold text-faint">{l.page}쪽</p>}
              <button
                type="button"
                onClick={() => {
                  setLine(l.text)
                  setPart(null)
                  // 날짜·시간처럼 보이면 칸도 미리 골라 둠
                  setTarget(parseDate(l.text) ? 'date' : parseTime(l.text) ? 'time' : 'code')
                }}
                className={cx('w-full rounded-xl border px-3 py-2 text-left font-mono text-[13.5px] break-all', line === l.text ? 'border-2 border-accent bg-accent-soft' : 'border-line bg-card')}
              >
                {l.text}
              </button>
            </div>
          ))}
          {!shown.length && <p className="py-6 text-center text-[14px] text-sub">맞는 글자가 없어요</p>}
        </div>
        {line && (
          <div className="border-t border-line pt-3">
            <p className="mb-1.5 text-[13px] text-sub">고른 글자 (낱말만 고를 수도 있어요)</p>
            <div className="no-scrollbar mb-2 flex flex-wrap gap-1.5">
              <button type="button" onClick={() => setPart(null)} className={cx('h-8 rounded-full px-3 text-[13px] font-semibold', part == null ? 'bg-accent text-accent-ink' : 'bg-card2 text-sub ring-1 ring-line')}>
                줄 전체
              </button>
              {words.slice(0, 16).map((w, i) => (
                <button key={i} type="button" onClick={() => setPart(w)} className={cx('h-8 max-w-full truncate rounded-full px-3 text-[13px] font-semibold', part === w ? 'bg-accent text-accent-ink' : 'bg-card2 text-sub ring-1 ring-line')}>
                  {w}
                </button>
              ))}
            </div>
            <p className="mb-1.5 font-bold">어디에 넣을까요?</p>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {TARGETS.map((t) => (
                <button key={t.v} type="button" onClick={() => setTarget(t.v)} className={cx('h-9 rounded-full px-3.5 text-[14px] font-semibold', target === t.v ? 'bg-accent text-accent-ink' : 'bg-card2 text-ink ring-1 ring-line')}>
                  {t.label}
                </button>
              ))}
            </div>
            <Btn block onClick={done}>
              {TARGETS.find((x) => x.v === target)?.label}에 넣기
            </Btn>
          </div>
        )}
      </div>
    </Sheet>
  )
}
