// 경비: 유로로 적으면 원화로 바꿔서 합계. 누가 냈는지, 카드·현금
import { useMemo, useState } from 'react'
import { takeParam } from '../lib/deeplink'
import { toast } from 'sonner'
import { Plus, Trash2, Wallet } from 'lucide-react'
import { removeItem, restoreItem, saveItem, useItems } from '../lib/db'
import { shortDate } from '../lib/dates'
import { EXPENSE_CATS, money } from '../lib/labels'
import { toKrw, useFx } from '../lib/live'
import { useTrip } from '../lib/trip'
import type { Expense, Item, MemberId } from '../lib/types'
import { Btn, Card, Chips, Empty, Fab, Field, Segmented, Sheet, SubPage, useLast } from '../components/ui'

type Edit = { id?: string; data: Expense }

export function ExpensesPage({ onClose }: { onClose: () => void }) {
  const { trip, tripId, today, phase, members, nameOf } = useTrip()
  const cur = trip.data.currency
  const fx = useFx(cur)
  const expenses = useItems('expense', tripId)
  const blank = (amount = 0): Edit => ({ data: { date: phase === 'during' ? today : trip.data.start, title: '', amount, currency: cur, category: 'food', paidBy: 'together', method: 'card' } })
  // 아이콘 길게 누르기 → "경비 적기"로 열었을 때 입력 칸 바로 열기
  // 환율 계산기의 [경비로 적기]면 금액까지 채워서
  const [edit, setEdit] = useState<Edit | null>(() => {
    if (!takeParam('new')) return null
    const a = Number(takeParam('amount'))
    return blank(Number.isFinite(a) && a > 0 ? a : 0)
  })

  const krwOf = (e: Expense) => e.krw ?? toKrw(e.amount, e.currency, fx) ?? 0
  const { total, byWho, byDate, localTotal } = useMemo(() => {
    const byWho: Record<string, number> = {}
    const byDate = new Map<string, Item<'expense'>[]>()
    let total = 0
    let localTotal = 0
    for (const e of expenses ?? []) {
      const k = krwOf(e.data)
      total += k
      if (e.data.currency === cur) localTotal += e.data.amount
      byWho[e.data.paidBy] = (byWho[e.data.paidBy] ?? 0) + k
      if (!byDate.has(e.data.date)) byDate.set(e.data.date, [])
      byDate.get(e.data.date)!.push(e)
    }
    return { total, byWho, localTotal, byDate: [...byDate.entries()].sort((a, b) => b[0].localeCompare(a[0])) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expenses, fx, cur])
  const rate = fx?.rates.KRW

  return (
    <SubPage title="경비" onClose={onClose}>
      <div className="mb-4 rounded-[24px] bg-ink p-5 text-bg">
        <p className="text-[14px] opacity-70">지금까지 쓴 돈</p>
        <p className="text-[32px] font-extrabold tabular">{money(total, 'KRW')}</p>
        {localTotal > 0 && cur !== 'KRW' && <p className="text-[14px] opacity-70 tabular">현지 통화로 {money(localTotal, cur)}</p>}
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          {[...members.map((m) => m.id as MemberId | 'together'), 'together' as const].map((id) => (
            <div key={id} className="rounded-2xl bg-white/10 py-2">
              <p className="text-[12px] opacity-70">{nameOf(id)}</p>
              <p className="text-[14px] font-bold tabular">{money(byWho[id] ?? 0, 'KRW')}</p>
            </div>
          ))}
        </div>
      </div>
      <Settle expenses={expenses ?? []} krwOf={krwOf} rate={rate} cur={cur} />
      {cur !== 'KRW' && <p className="mb-4 px-1 text-[13px] text-faint">
        {rate ? `1 ${cur} = ${Math.round(rate).toLocaleString('ko-KR')}원 (${new Date(fx!.at).toLocaleDateString('ko-KR')} 기준)` : '환율을 아직 못 불러왔어요. 인터넷이 되면 자동으로 계산돼요.'}
      </p>}

      {expenses && expenses.length === 0 && <Empty icon={Wallet} title="아직 쓴 돈이 없어요" desc="밥값·교통비·쇼핑을 그때그때 적어 두면 여행 끝나고 정리가 쉬워요." />}

      {byDate.map(([date, list]) => (
        <div key={date} className="mb-4">
          <p className="mb-1.5 flex justify-between px-1 text-[14px] font-bold text-sub">
            <span>{date ? shortDate(date) : '날짜 없음'}</span>
            <span className="tabular">{money(list.reduce((s, e) => s + krwOf(e.data), 0), 'KRW')}</span>
          </p>
          <Card className="!px-0 !py-0">
            {list.map((e) => {
              const c = EXPENSE_CATS[e.data.category] ?? EXPENSE_CATS.etc
              return (
                <button key={e.id} onClick={() => setEdit({ id: e.id, data: e.data })} className="flex w-full items-center gap-3 border-b border-line px-4 py-3 text-left last:border-0">
                  <span className="text-[22px]">{c.emoji}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{e.data.title || c.label}</span>
                    <span className="block text-[13px] text-sub">
                      {nameOf(e.data.paidBy)} · {e.data.method === 'cash' ? '현금' : '카드'}
                    </span>
                  </span>
                  <span className="text-right tabular">
                    <span className="block font-bold">{money(e.data.amount, e.data.currency)}</span>
                    {e.data.currency !== 'KRW' && <span className="block text-[12px] text-faint">{money(krwOf(e.data), 'KRW')}</span>}
                  </span>
                </button>
              )
            })}
          </Card>
        </div>
      ))}

      <Fab
        icon={Plus}
        label="쓴 돈 적기"
        onClick={() => setEdit(blank())}
      />
      <ExpenseSheet edit={edit} onClose={() => setEdit(null)} />
    </SubPage>
  )
}

function ExpenseSheet({ edit, onClose }: { edit: Edit | null; onClose: () => void }) {
  const shown = useLast(edit)
  return (
    <Sheet open={!!edit} onClose={onClose} title={shown?.id ? '경비 고치기' : '쓴 돈 적기'}>
      {shown && <ExpenseForm key={shown.id ?? 'new'} edit={shown} onClose={onClose} />}
    </Sheet>
  )
}

function ExpenseForm({ edit, onClose }: { edit: Edit; onClose: () => void }) {
  const { trip, tripId, days, dayNo, members } = useTrip()
  const fx = useFx(trip.data.currency)
  const [f, setF] = useState<Expense>(edit.data)
  const [amountText, setAmountText] = useState(edit.data.amount ? String(edit.data.amount) : '')
  const set = (p: Partial<Expense>) => setF((x) => ({ ...x, ...p }))
  const amount = parseFloat(amountText.replace(',', '.')) || 0
  const krw = toKrw(amount, f.currency, fx)

  const save = async () => {
    if (!amount) return toast.error('금액을 넣어 주세요')
    // 원화는 적는 순간의 환율로 고정 (나중에 환율이 바뀌어도 그대로)
    const keepRate = edit.id && edit.data.amount === amount && edit.data.currency === f.currency && edit.data.krw != null
    await saveItem('expense', tripId, { ...f, amount, title: f.title.trim(), krw: keepRate ? edit.data.krw : krw != null ? Math.round(krw) : undefined }, edit.id)
    onClose()
  }
  const del = async () => {
    if (!edit.id) return
    const item = { id: edit.id, tripId, kind: 'expense' as const, data: edit.data }
    await removeItem(item)
    onClose()
    toast('지웠어요', { action: { label: '되돌리기', onClick: () => void restoreItem(item) } })
  }
  const currencies = [...new Set([trip.data.currency, 'KRW'])]

  return (
    <>
      <div className="mb-4 flex items-end gap-2">
        <input
          className="field !h-16 !text-[30px] font-bold tabular"
          inputMode="decimal"
          placeholder="0"
          value={amountText}
          onChange={(e) => setAmountText(e.target.value.replace(/[^\d.,]/g, ''))}
          autoFocus={!edit.id}
        />
        <div className="w-28 shrink-0">
          <Segmented value={f.currency} onChange={(currency) => set({ currency })} options={currencies.map((c) => ({ value: c, label: c === 'KRW' ? '원' : c === 'EUR' ? '€' : c }))} />
        </div>
      </div>
      {f.currency !== 'KRW' && amount > 0 && <p className="-mt-2 mb-4 px-1 text-[14px] text-sub tabular">≈ {krw != null ? money(krw, 'KRW') : '환율 정보 없음'}</p>}
      <Field label="무엇에">
        <Chips
          value={f.category}
          onChange={(category) => set({ category })}
          options={(Object.keys(EXPENSE_CATS) as Expense['category'][]).map((k) => ({ value: k, label: `${EXPENSE_CATS[k].emoji} ${EXPENSE_CATS[k].label}` }))}
        />
      </Field>
      <Field label="내용 (선택)">
        <input className="field" value={f.title} placeholder="예: 점심, 기념품" onChange={(e) => set({ title: e.target.value })} />
      </Field>
      <Field label="누가 냈나요">
        <Segmented<MemberId | 'together'>
          value={f.paidBy}
          onChange={(paidBy) => set({ paidBy })}
          options={[...members.map((m) => ({ value: m.id as MemberId | 'together', label: m.name })), { value: 'together', label: '같이' }]}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="결제">
          <Segmented value={f.method} onChange={(method) => set({ method })} options={[{ value: 'card', label: '카드' }, { value: 'cash', label: '현금' }]} />
        </Field>
        <Field label="날짜">
          <select className="field" value={f.date} onChange={(e) => set({ date: e.target.value })}>
            {!days.includes(f.date) && <option value={f.date}>{f.date ? shortDate(f.date) : '날짜 없음'}</option>}
            {days.map((d) => (
              <option key={d} value={d}>
                {dayNo(d)}일차 {shortDate(d)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="flex gap-2 pt-1">
        {edit.id && <Btn variant="danger" icon={Trash2} onClick={del} aria-label="삭제" />}
        <Btn block onClick={save}>
          저장
        </Btn>
      </div>
    </>
  )
}

/** 정산: 각자 낸 돈을 반씩 나눴을 때 누가 누구에게 얼마를 보내면 되는지. "같이"(공동 지갑)로 낸 돈은 빼고 계산해요. */
function Settle({ expenses, krwOf, rate, cur }: { expenses: Item<'expense'>[]; krwOf: (e: Expense) => number; rate?: number; cur: string }) {
  const { members, nameOf } = useTrip()
  // 모두 현지 통화로 적었으면 현지 통화로(환율 없어도 됨), 섞여 있으면 원화로 계산
  const allLocal = expenses.every((e) => e.data.paidBy === 'together' || e.data.currency === cur)
  const unit = allLocal ? cur : 'KRW'
  const byWho: Record<string, number> = {}
  for (const e of expenses) byWho[e.data.paidBy] = (byWho[e.data.paidBy] ?? 0) + (allLocal ? e.data.amount : krwOf(e.data))
  if (members.length < 2) return null
  const [a, b] = members
  const pa = byWho[a.id] ?? 0
  const pb = byWho[b.id] ?? 0
  if (pa + pb === 0) return null
  const diff = (pa - pb) / 2
  const round = (n: number) => (unit === 'KRW' ? Math.round(Math.abs(n) / 100) * 100 : Math.round(Math.abs(n) * 100) / 100)
  const even = round(diff) === 0
  const from = diff > 0 ? b : a
  const to = diff > 0 ? a : b
  return (
    <div className="mb-3 rounded-[20px] bg-card p-4 shadow-card">
      <p className="text-[13px] font-semibold text-sub">반반 정산 (각자 낸 돈 기준)</p>
      {even ? (
        <p className="mt-1 text-[17px] font-bold">딱 반반이에요. 보낼 돈 없어요 🙂</p>
      ) : (
        <p className="mt-1 text-[17px] font-bold">
          {nameOf(from.id)} → {nameOf(to.id)} <span className="text-accent">{money(round(diff), unit)}</span>
          {rate ? (
            <span className="ml-1 text-[14px] font-semibold text-sub">
              (≈ {unit === 'KRW' ? money(Math.round(Math.abs(diff) / rate), cur) : money(Math.round((Math.abs(diff) * rate) / 100) * 100, 'KRW')})
            </span>
          ) : null}
        </p>
      )}
      <p className="mt-1 text-[12px] text-faint">
        {nameOf(a.id)} {money(pa, unit)} · {nameOf(b.id)} {money(pb, unit)}를 반씩 나눈 금액이에요. "같이"로 적은 돈은 공동 지갑이라 빼고 계산해요.
      </p>
    </div>
  )
}
