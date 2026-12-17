// 처음 설정(이름·여행 비밀번호 정하기)과 로그인 화면
import { useEffect, useState } from 'react'
import { Heart, LoaderCircle, WifiOff } from 'lucide-react'
import { api } from '../lib/api'
import { refreshMe } from '../lib/sync'
import type { Member, MemberId } from '../lib/types'
import { Btn, Field, Sheet, cx } from './ui'
import { Wordmark } from './Wordmark'

type Status = { setup: boolean; members: Member[]; needsCode: boolean }

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="pt-safe pb-safe flex min-h-dvh flex-col bg-bg">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-10">
        <div className="mb-8 text-center">
          <img src="/icon.svg" alt="" className="mx-auto mb-4 size-20 rounded-[22px] shadow-card" />
          <h1>
            <Wordmark className="mx-auto h-[34px] w-auto text-[var(--brand)]" />
          </h1>
          <p className="mt-2 text-sub">우리 둘의 모든 여행 · 일정·예약·준비물</p>
        </div>
        {children}
      </div>
    </div>
  )
}

/** 로그인 정보가 없을 때: 서버에 물어보고 처음 설정 또는 로그인 화면을 보여 줍니다 */
export function AuthGate({ onDone }: { onDone: () => void }) {
  const [status, setStatus] = useState<Status | null>(null)
  const [error, setError] = useState('')
  const load = () => {
    setError('')
    api<Status>('/api/status')
      .then(setStatus)
      .catch(() => setError('서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.'))
  }
  useEffect(load, [])
  if (error)
    return (
      <Shell>
        <div className="text-center">
          <WifiOff className="mx-auto mb-3 size-8 text-faint" />
          <p className="mb-5 text-sub">{error}</p>
          <Btn variant="soft" onClick={load}>
            다시 시도
          </Btn>
        </div>
      </Shell>
    )
  if (!status)
    return (
      <Shell>
        <LoaderCircle className="mx-auto size-7 animate-spin text-faint" />
      </Shell>
    )
  return status.setup ? <Login members={status.members} onDone={onDone} /> : <Setup needsCode={status.needsCode} onDone={onDone} />
}

function Setup({ needsCode, onDone }: { needsCode: boolean; onDone: () => void }) {
  const [names, setNames] = useState<[string, string]>(['', ''])
  const [me, setMe] = useState<MemberId>('a')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ok = names[0].trim() && names[1].trim() && pw.length >= 4 && pw === pw2 && (!needsCode || code.trim())
  const submit = async () => {
    setBusy(true)
    setError('')
    try {
      await api('/api/setup', { body: { names, password: pw, me, code } })
      await refreshMe()
      onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : '설정하지 못했어요.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Shell>
      <p className="mb-5 rounded-2xl bg-accent-soft p-4 text-[15px] leading-relaxed text-accent">
        처음 한 번만 설정해요. 정한 <b>여행 비밀번호</b>를 짝꿍에게 알려 주면, 짝꿍은 이름을 고르고 비밀번호만 넣으면 돼요.
      </p>
      <div className="grid grid-cols-2 gap-3">
        {[0, 1].map((i) => (
          <Field key={i} label={i === 0 ? '한 사람 이름' : '다른 사람 이름'}>
            <input
              className="field"
              value={names[i]}
              maxLength={20}
              placeholder={i === 0 ? '예: 경훈' : '예: 지수'}
              onChange={(e) => setNames((n) => (i === 0 ? [e.target.value, n[1]] : [n[0], e.target.value]))}
            />
          </Field>
        ))}
      </div>
      <Field label="이 휴대폰을 쓰는 사람은?">
        <div className="grid grid-cols-2 gap-3">
          {(['a', 'b'] as const).map((id, i) => (
            <button
              key={id}
              type="button"
              onClick={() => setMe(id)}
              className={cx('press h-12 rounded-2xl border font-semibold', me === id ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-card')}
            >
              {names[i].trim() || (i === 0 ? '첫 번째' : '두 번째')}
            </button>
          ))}
        </div>
      </Field>
      <Field label="여행 비밀번호 (4자 이상)">
        <input className="field" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
      </Field>
      <Field label="비밀번호 한 번 더">
        <input className="field" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" />
        {pw2 && pw !== pw2 && <span className="mt-1 block text-[13px] text-[#c0392b]">비밀번호가 서로 달라요.</span>}
      </Field>
      {needsCode && (
        <Field label="시작 코드" hint="앱을 올릴 때 정해 둔 코드예요 (Railway의 SETUP_CODE).">
          <input className="field" value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="off" />
        </Field>
      )}
      {error && <p className="mb-3 text-center text-[14px] text-[#c0392b]">{error}</p>}
      <Btn block disabled={!ok} loading={busy} onClick={submit}>
        시작하기
      </Btn>
    </Shell>
  )
}

export function Login({ members, onDone, compact }: { members: Member[]; onDone: () => void; compact?: boolean }) {
  const [who, setWho] = useState<MemberId | ''>('')
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [forgot, setForgot] = useState(false)
  const submit = async () => {
    if (!who) return
    setBusy(true)
    setError('')
    try {
      await api('/api/login', { body: { member: who, password: pw } })
      await refreshMe()
      onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : '로그인하지 못했어요.')
    } finally {
      setBusy(false)
    }
  }
  const body = (
    <>
      <p className="mb-3 text-center font-semibold text-sub">누구세요?</p>
      <div className="mb-5 grid grid-cols-2 gap-3">
        {members.map((m) => (
          <button
            key={m.id}
            onClick={() => setWho(m.id)}
            className={cx(
              'press flex h-24 flex-col items-center justify-center gap-1 rounded-3xl border text-[18px] font-bold',
              who === m.id ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-card',
            )}
          >
            <Heart className={cx('size-6', who === m.id && 'fill-current')} />
            {m.name}
          </button>
        ))}
      </div>
      <Field label="여행 비밀번호">
        <input
          className="field"
          type="password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
          autoComplete="current-password"
        />
      </Field>
      {error && <p className="mb-3 text-center text-[14px] text-[#c0392b]">{error}</p>}
      <Btn block disabled={!who || !pw} loading={busy} onClick={submit}>
        들어가기
      </Btn>
      <button onClick={() => setForgot(true)} className="press mx-auto mt-4 block px-3 py-2 text-[14px] font-semibold text-accent">
        비밀번호를 잊었어요
      </button>
      <ForgotSheet open={forgot} onClose={() => setForgot(false)} members={members} who={who} onDone={onDone} />
    </>
  )
  if (compact) return body
  return <Shell>{body}</Shell>
}

function ForgotSheet({ open, onClose, members, who, onDone }: { open: boolean; onClose: () => void; members: Member[]; who: MemberId | ''; onDone: () => void }) {
  const [me, setMe] = useState<MemberId | ''>(who)
  const [code, setCode] = useState('')
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => setMe(who), [who])
  const submit = async () => {
    if (!me) return
    setBusy(true)
    setError('')
    try {
      await api('/api/recover', { body: { member: me, code, password: pw } })
      await refreshMe()
      onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : '다시 정하지 못했어요.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet open={open} onClose={onClose} title="비밀번호 다시 정하기">
      <div className="mb-5 rounded-2xl bg-card2 p-4 text-[14px] leading-relaxed">
        <b className="mb-1 block text-[15px]">💑 짝꿍 폰에서 정하기 (가장 쉬워요)</b>
        이미 로그인된 휴대폰에서 <b>더보기 → 이름·비밀번호</b>를 열면 지금 비밀번호를 몰라도 새 비밀번호를 정할 수 있어요. 그다음 이 폰에서 새 비밀번호로 들어오세요.
      </div>
      <p className="mb-2 text-[15px] font-bold">🔑 복구 코드로 정하기</p>
      <p className="mb-3 text-[13px] text-sub">더보기 → 이름·비밀번호에서 만들어 둔 12자리 코드예요.</p>
      <div className="mb-3 grid grid-cols-2 gap-2">
        {members.map((m) => (
          <button key={m.id} onClick={() => setMe(m.id)} className={cx('press h-11 rounded-2xl border font-semibold', me === m.id ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-card')}>
            {m.name}
          </button>
        ))}
      </div>
      <Field>
        <input className="field uppercase tracking-wider" placeholder="복구 코드 (예: ABCD-EFGH-JKLM)" value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" autoComplete="off" />
      </Field>
      <Field>
        <input className="field" type="password" placeholder="새 비밀번호 (4자 이상)" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
      </Field>
      {error && <p className="mb-3 text-center text-[14px] text-[#c0392b]">{error}</p>}
      <Btn block disabled={!me || code.length < 8 || pw.length < 4} loading={busy} onClick={submit}>
        새 비밀번호로 들어가기
      </Btn>
    </Sheet>
  )
}

export function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center bg-bg">
      <img src="/icon.svg" alt="" className="size-16 animate-pulse rounded-[18px]" />
    </div>
  )
}
