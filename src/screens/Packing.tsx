// 준비물: 사람별로 나눠 체크. 살 것 표시, 가방 이름
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Check, Luggage, Plus, ShoppingCart, Star, Trash2 } from 'lucide-react'
import { patchItem, removeItem, restoreItem, saveItem, useItems } from '../lib/db'
import { useTrip } from '../lib/trip'
import type { Item, MemberId, Pack } from '../lib/types'
import { Btn, Chips, Empty, Field, Progress, Segmented, Sheet, SubPage, cx, useLast } from '../components/ui'

type Who = 'all' | MemberId | 'both'

const STARTER: Array<[string, string, MemberId | 'both']> = [
  ['여권', '서류', 'both'], ['항공권·호텔 바우처', '서류', 'both'], ['국제운전면허증 (필요하면)', '서류', 'both'], ['여행자 보험 증서', '서류', 'both'],
  ['신용카드 2장 이상', '돈', 'both'], ['유로 현금 조금', '돈', 'both'],
  ['휴대폰 충전기', '전자기기', 'both'], ['보조배터리', '전자기기', 'both'], ['멀티 어댑터 (C타입)', '전자기기', 'both'], ['eSIM·유심', '전자기기', 'both'],
  ['상비약 (소화제·진통제·밴드)', '생활', 'both'], ['우산', '생활', 'both'], ['소매치기 방지 가방', '생활', 'both'],
  ['두꺼운 외투 (1월 유럽)', '옷', 'both'], ['편한 운동화', '옷', 'both'], ['잠옷', '옷', 'both'],
]

export function PackingPage({ onClose }: { onClose: () => void }) {
  const { tripId, members, me } = useTrip()
  const packs = useItems('pack', tripId)
  const [who, setWho] = useState<Who>('all')
  const [buyOnly, setBuyOnly] = useState(false)
  const [text, setText] = useState('')
  const [edit, setEdit] = useState<Item<'pack'> | null>(null)
  const [lastCat, setLastCat] = useState('기타')
  const [must, setMust] = useState(false)

  const list = useMemo(
    () => (packs ?? []).filter((p) => (who === 'all' || p.data.owner === who) && (!buyOnly || p.data.toBuy)),
    [packs, who, buyOnly],
  )
  const groups = useMemo(() => {
    const m = new Map<string, Item<'pack'>[]>()
    for (const p of list) {
      const k = p.data.category || '기타'
      if (!m.has(k)) m.set(k, [])
      m.get(k)!.push(p)
    }
    for (const arr of m.values()) arr.sort((a, b) => Number(a.data.done) - Number(b.data.done) || a.data.name.localeCompare(b.data.name, 'ko'))
    return [...m.entries()]
  }, [list])
  const cats = useMemo(() => [...new Set((packs ?? []).map((p) => p.data.category || '기타'))], [packs])
  const done = list.filter((p) => p.data.done).length

  const add = async () => {
    const name = text.trim()
    if (!name) return
    await saveItem('pack', tripId, { name, category: lastCat, owner: who === 'all' ? 'both' : who, done: false, toBuy: buyOnly, ...(must ? { must: true } : {}) })
    setText('')
    setMust(false)
  }
  const addStarter = async () => {
    for (const [name, category, owner] of STARTER) await saveItem('pack', tripId, { name, category, owner, done: false })
    toast.success('기본 준비물을 넣었어요. 필요 없는 건 눌러서 지우세요.')
  }

  return (
    <SubPage title="준비물" onClose={onClose}>
      <div className="mb-3">
        <Segmented<Who>
          value={who}
          onChange={setWho}
          options={[{ value: 'all', label: '전체' }, ...members.map((m) => ({ value: m.id as Who, label: m.id === me?.id ? `${m.name}(나)` : m.name })), { value: 'both', label: '같이' }]}
        />
      </div>
      <div className="mb-4 flex items-center gap-3 px-1">
        <Progress value={list.length ? done / list.length : 0} className="flex-1" />
        <span className="text-[14px] font-bold text-sub tabular">
          {done}/{list.length}
        </span>
        <button
          onClick={() => setBuyOnly((v) => !v)}
          className={cx('flex h-8 items-center gap-1 rounded-full px-3 text-[13px] font-semibold', buyOnly ? 'bg-warn text-white' : 'bg-warn-soft text-warn')}
        >
          <ShoppingCart className="size-3.5" /> 살 것만
        </button>
      </div>

      {packs && packs.length === 0 && (
        <Empty icon={Luggage} title="준비물이 없어요" desc="아래 칸에 적거나, 유럽 겨울 여행 기본 목록으로 시작해 보세요." action={<Btn variant="soft" onClick={addStarter}>기본 목록 넣기</Btn>} />
      )}

      {packs && packs.length > 0 && (
        <p className="mb-3 px-1 text-[13px] text-faint">여권처럼 중요한 건 ★ 꼭 챙길 것으로 표시하세요 (추가할 때 ★꼭 누르기, 또는 준비물을 길게 누르기). 출발 전 알림에서 다시 물어봐요.</p>
      )}

      {groups.map(([cat, items]) => (
        <div key={cat} className="mb-4">
          <p className="mb-1.5 px-1 text-[14px] font-bold text-sub">
            {cat} <span className="font-normal text-faint">{items.filter((i) => i.data.done).length}/{items.length}</span>
          </p>
          <ul className="overflow-hidden rounded-[20px] bg-card shadow-card">
            {items.map((p) => (
              <li key={p.id} className="flex items-center border-b border-line last:border-0">
                <button
                  onClick={() => patchItem(p, { done: !p.data.done })}
                  onContextMenu={(e) => {
                    // 길게 누르면 ★ 꼭 챙길 것 켜기/끄기
                    e.preventDefault()
                    void patchItem(p, { must: !p.data.must })
                    toast(p.data.must ? `"${p.data.name}" 꼭 챙길 것에서 뺐어요` : `"${p.data.name}" ★ 꼭 챙길 것으로 표시했어요`)
                  }}
                  className="flex min-h-[52px] flex-1 items-center gap-3 px-4 text-left select-none [-webkit-touch-callout:none]"
                >
                  <span
                    className={cx(
                      'grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors',
                      p.data.done ? 'border-ok bg-ok text-white' : 'border-line',
                    )}
                  >
                    {p.data.done && <Check className="size-4" strokeWidth={3} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cx(p.data.done && 'text-faint line-through')}>{p.data.name}</span>
                    {p.data.must && <span className={cx('ml-1.5 inline-block rounded-full bg-[#c0392b14] px-1.5 py-px align-[2px] text-[11px] font-bold text-[#c0392b]', p.data.done && 'opacity-60')}>★ 꼭</span>}
                  </span>
                </button>
                <button onClick={() => setEdit(p)} className="flex h-[52px] items-center gap-1 pr-4 pl-1 text-[12px] font-semibold">
                  {p.data.toBuy && !p.data.done && <span className="rounded-full bg-warn-soft px-2 py-0.5 text-warn">살 것</span>}
                  {p.data.bag && <span className="rounded-full bg-card2 px-2 py-0.5 text-sub ring-1 ring-line">{p.data.bag}</span>}
                  <span className={cx('rounded-full px-2 py-0.5', p.data.owner === 'both' ? 'bg-accent-soft text-accent' : 'bg-sky-soft text-sky')}>
                    {p.data.owner === 'both' ? '같이' : (members.find((m) => m.id === p.data.owner)?.name ?? '?')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}

      <div className="pb-safe fixed inset-x-0 bottom-0 z-10 border-t border-line bg-card/95 backdrop-blur lg:left-[248px]">
        <div className="mx-auto max-w-xl px-4 pt-2.5 lg:mx-0 lg:max-w-4xl lg:px-8 lg:pb-3">
          {cats.length > 0 && (
            <div className="no-scrollbar mb-2 flex gap-1.5 overflow-x-auto">
              {[...new Set([...cats, '기타'])].map((c) => (
                <button key={c} onClick={() => setLastCat(c)} className={cx('h-7 shrink-0 rounded-full px-2.5 text-[13px] font-semibold', lastCat === c ? 'bg-ink text-bg' : 'bg-card2 text-sub ring-1 ring-line')}>
                  {c}
                </button>
              ))}
            </div>
          )}
          <div className="flex gap-2">
            <input
              className="field"
              placeholder={`${lastCat}에 추가 (${who === 'all' || who === 'both' ? '같이' : members.find((m) => m.id === who)?.name})`}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && add()}
              enterKeyHint="done"
            />
            <button
              type="button"
              onClick={() => setMust((v) => !v)}
              aria-pressed={must}
              aria-label="꼭 챙길 것"
              className={cx('press flex h-12 shrink-0 items-center gap-0.5 rounded-2xl px-2.5 text-[13px] font-bold', must ? 'bg-[#c0392b] text-white' : 'bg-card2 text-faint ring-1 ring-line')}
            >
              <Star className="size-4" fill={must ? 'currentColor' : 'none'} /> 꼭
            </button>
            <Btn icon={Plus} onClick={add} disabled={!text.trim()} aria-label="추가" />
          </div>
        </div>
      </div>
      <PackSheet item={edit} onClose={() => setEdit(null)} cats={cats} />
    </SubPage>
  )
}

function PackSheet({ item, onClose, cats }: { item: Item<'pack'> | null; onClose: () => void; cats: string[] }) {
  const shown = useLast(item)
  return (
    <Sheet open={!!item} onClose={onClose} title="준비물 고치기">
      {shown && <PackForm key={shown.id} item={shown} onClose={onClose} cats={cats} />}
    </Sheet>
  )
}

function PackForm({ item, onClose, cats }: { item: Item<'pack'>; onClose: () => void; cats: string[] }) {
  const { members } = useTrip()
  const [f, setF] = useState<Pack>(item.data)
  const set = (p: Partial<Pack>) => setF((x) => ({ ...x, ...p }))
  const save = async () => {
    if (!f.name.trim()) return
    await saveItem('pack', item.tripId, { ...f, name: f.name.trim(), category: f.category.trim() || '기타' }, item.id)
    onClose()
  }
  const del = async () => {
    await removeItem(item)
    onClose()
    toast('지웠어요', { action: { label: '되돌리기', onClick: () => void restoreItem(item) } })
  }
  return (
    <>
      <Field label="이름">
        <input className="field" value={f.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <Field label="누구 것">
        <Segmented<MemberId | 'both'> value={f.owner} onChange={(owner) => set({ owner })} options={[...members.map((m) => ({ value: m.id, label: m.name })), { value: 'both' as const, label: '같이' }]} />
      </Field>
      <Field label="분류">
        <input className="field mb-2" value={f.category} onChange={(e) => set({ category: e.target.value })} />
        <Chips value={f.category} onChange={(category) => set({ category })} options={cats.map((c) => ({ value: c, label: c }))} />
      </Field>
      <Field label="어느 가방" hint="예: 캐리어, 기내용, 크로스백">
        <input className="field" value={f.bag ?? ''} onChange={(e) => set({ bag: e.target.value })} />
      </Field>
      <label className="mb-3 flex items-center gap-3 px-1">
        <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={!!f.must} onChange={(e) => set({ must: e.target.checked })} />
        <span>
          ★ 꼭 챙길 것 <span className="text-[13px] text-sub">(출발 전 알림에서 다시 물어봐요)</span>
        </span>
      </label>
      <label className="mb-5 flex items-center gap-3 px-1">
        <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={!!f.toBuy} onChange={(e) => set({ toBuy: e.target.checked })} />
        <span>아직 사야 해요</span>
      </label>
      <div className="flex gap-2">
        <Btn variant="danger" icon={Trash2} onClick={del} aria-label="삭제" />
        <Btn block onClick={save}>
          저장
        </Btn>
      </div>
    </>
  )
}
