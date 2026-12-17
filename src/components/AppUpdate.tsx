// 새 버전 알림: 가운데 팝업 → [지금 업데이트] / [나중에] (나중에는 위쪽 작은 띠로 남음)
import { useEffect } from 'react'
import { Sparkles } from 'lucide-react'
import { autoCheck, later, openDialog, startUpdate, useAppUpdate } from '../lib/appUpdate'

export function AppUpdate() {
  const s = useAppUpdate()
  useEffect(() => {
    void autoCheck()
  }, [])
  const l = s.latest
  if (!l || !s.available) return null
  const mb = l.size ? `${(l.size / 1048576).toFixed(1)}MB` : ''
  return (
    <>
      {s.banner && !s.dialog && (
        <button
          onClick={openDialog}
          className="press fixed inset-x-0 top-0 z-[60] flex items-center justify-center gap-1.5 bg-accent px-4 pt-[max(env(safe-area-inset-top),6px)] pb-1.5 text-[13px] font-semibold text-accent-ink"
        >
          <Sparkles className="size-3.5" /> 새 버전이 있어요 · <u>업데이트</u>
        </button>
      )}
      {s.dialog && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/40 p-6" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-[24px] bg-card p-6 shadow-card">
            <span className="mb-3 grid size-11 place-items-center rounded-2xl bg-accent-soft text-accent">
              <Sparkles className="size-6" />
            </span>
            <p className="text-[19px] font-extrabold">새 버전 v{l.versionName}가 나왔어요</p>
            {s.installed && <p className="mt-0.5 text-[13px] text-sub">지금 쓰는 버전 v{s.installed}{mb && ` · 받을 크기 ${mb}`}</p>}
            {l.notes?.length > 0 && (
              <ul className="mt-3 space-y-1.5 text-[14px] leading-snug">
                {l.notes.slice(0, 4).map((n) => (
                  <li key={n} className="flex gap-2">
                    <span className="text-accent">•</span>
                    <span>{n}</span>
                  </li>
                ))}
              </ul>
            )}
            {!s.installed && (
              <p className="mt-3 rounded-2xl bg-warn-soft p-3 text-[13px] leading-snug text-warn">
                이번 한 번만 직접 설치해 주세요: 받은 파일을 열고 "업데이트"를 누르면 돼요. 다음 버전부터는 앱 안에서 바로 업데이트돼요.
              </p>
            )}
            <p className="mt-3 text-[12px] text-faint">일정·예약·사진은 그대로 남아요.</p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button onClick={later} className="press h-12 rounded-2xl border border-line font-semibold text-sub">
                나중에
              </button>
              <button onClick={() => startUpdate()} className="press h-12 rounded-2xl bg-accent font-semibold text-accent-ink">
                지금 업데이트
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
