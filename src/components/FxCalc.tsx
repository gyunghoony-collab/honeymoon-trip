// 환율 계산기: 현지 돈 ↔ 원화. 인터넷이 없으면 마지막으로 받아 둔 환율로 계산해요.
import { useState } from 'react'
import { ArrowLeftRight } from 'lucide-react'
import { useFx } from '../lib/live'
import { CURRENCY_SIGN } from '../lib/labels'
import { putParam } from '../lib/deeplink'
import { setMorePage } from '../lib/morePage'
import { Card, cx } from './ui'

const QUICK = [5, 10, 20, 50, 100]

export function FxCalc({ currency, onExpense, className }: { currency: string; onExpense?: () => void; className?: string }) {
  const fx = useFx(currency)
  const [text, setText] = useState('')
  const [toLocal, setToLocal] = useState(false) // false: 현지 돈 → 원, true: 원 → 현지 돈
  const rate = fx?.rates.KRW // 현지 1단위 = rate 원
  const sign = CURRENCY_SIGN[currency] ?? currency + ' '
  const n = parseFloat(text.replace(/,/g, '').replace(/[^\d.]/g, ''))
  const result = !rate || !Number.isFinite(n) ? null : toLocal ? n / rate : n * rate
  const at = fx ? new Date(fx.at) : null

  const fmt = (v: number, local: boolean) =>
    local ? `${sign}${v.toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : `${Math.round(v).toLocaleString('ko-KR')}원`

  return (
    <Card className={className}>
      <div className="flex items-center gap-2">
        <b className="text-[15px]">환율 계산</b>
        <span className="ml-auto text-[12.5px] text-sub tabular">
          {rate ? `1${sign.trim()} = ${Math.round(rate).toLocaleString('ko-KR')}원${at ? ` · ${at.getMonth() + 1}/${at.getDate()}` : ''}` : '환율을 아직 못 받았어요'}
        </span>
      </div>
      <div className="mt-2.5 flex gap-2">
        <label className="field flex !w-auto min-w-0 flex-1 items-center gap-1 !py-0">
          <span className="text-[22px] font-bold text-sub">{toLocal ? '원' : sign.trim()}</span>
          <input
            inputMode="decimal"
            enterKeyHint="done"
            className="h-12 min-w-0 flex-1 bg-transparent text-[24px] font-bold tabular outline-none"
            placeholder="0"
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label={toLocal ? '원화 금액' : '현지 금액'}
          />
        </label>
        <button
          type="button"
          aria-label="방향 바꾸기"
          onClick={() => {
            setToLocal((v) => !v)
            setText(result != null ? (toLocal ? result.toFixed(2) : String(Math.round(result))) : '')
          }}
          className="press grid size-12 shrink-0 place-items-center rounded-2xl bg-card2 ring-1 ring-line"
        >
          <ArrowLeftRight className="size-5" />
        </button>
      </div>
      <p className={cx('mt-2 text-[28px] leading-tight font-black tabular', result != null ? 'text-accent' : 'text-faint')}>
        = {result != null ? fmt(result, toLocal) : toLocal ? `${sign}0` : '0원'}
      </p>
      {!toLocal && (
        <div className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto">
          {QUICK.map((q) => (
            <button key={q} type="button" onClick={() => setText(String(q))} className="press h-8 shrink-0 rounded-full bg-card2 px-3 text-[13px] font-semibold text-sub ring-1 ring-line">
              {sign.trim()}
              {q}
            </button>
          ))}
        </div>
      )}
      {result != null && !toLocal && onExpense && (
        <button
          type="button"
          onClick={() => {
            putParam('new', '1')
            putParam('amount', String(n))
            setMorePage('expense')
            onExpense()
          }}
          className="press mt-2.5 h-10 w-full rounded-2xl bg-accent-soft text-[14px] font-semibold text-accent"
        >
          {fmt(n, true)} 경비로 적기
        </button>
      )}
    </Card>
  )
}
