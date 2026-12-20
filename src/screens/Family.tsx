// 더보기 → 가족에게 보여 주기: 부모님께 보낼 보기 전용 링크 켜기·끄기
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Copy, ExternalLink, RefreshCw, Share2 } from 'lucide-react'
import { api } from '../lib/api'
import { Btn, Card, SectionTitle, SubPage } from '../components/ui'

type Fam = { enabled: boolean; token: string; showHotel: boolean }

export function FamilyPage({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState<Fam | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    api<Fam>('/api/family').then(setF, () => toast.error('인터넷이 연결되면 설정할 수 있어요.'))
  }, [])
  const update = async (p: Partial<Fam> & { renew?: boolean }) => {
    setBusy(true)
    try {
      setF(await api<Fam>('/api/family', { body: p }))
    } catch {
      toast.error('바꾸지 못했어요. 인터넷 연결을 확인해 주세요.')
    } finally {
      setBusy(false)
    }
  }
  const link = f?.token ? `${location.origin}/family/${f.token}` : ''
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      toast.success('링크를 복사했어요. 카톡으로 보내 주세요.')
    } catch {
      toast.error('복사하지 못했어요')
    }
  }
  const share = async () => {
    try {
      await navigator.share({ title: '우리 여행 일정', text: '우리 여행 일정이에요. 지금 어디서 뭘 하는지 볼 수 있어요.', url: link })
    } catch {
      /* 닫음 */
    }
  }

  return (
    <SubPage title="가족에게 보여 주기" onClose={onClose}>
      <Card className="mb-3">
        <p className="text-[14.5px] leading-relaxed">
          부모님께 보낼 <b>보기 전용 링크</b>예요. 로그인 없이 링크만 누르면 <b>며칠째·어느 도시, 현지 시각, 지금 하는 일정, 날짜별 일정</b>이 보여요.
        </p>
        <p className="mt-2 text-[13px] text-sub">예약번호·메모·사진·경비·준비물은 보이지 않아요. 끄면 링크가 바로 막혀요.</p>
      </Card>
      {f && (
        <>
          <Card className="mb-3">
            <label className="flex items-center gap-3">
              <input type="checkbox" className="size-6 accent-[var(--accent)]" checked={f.enabled} disabled={busy} onChange={(e) => update({ enabled: e.target.checked })} />
              <span className="flex-1 font-bold">{f.enabled ? '링크 켜짐 · 가족이 볼 수 있어요' : '링크 꺼짐'}</span>
            </label>
            <label className="mt-3 flex items-center gap-3 text-[15px]">
              <input type="checkbox" className="size-5 accent-[var(--accent)]" checked={f.showHotel} disabled={busy} onChange={(e) => update({ showHotel: e.target.checked })} />
              <span>숙소 이름·주소도 보여 주기</span>
            </label>
          </Card>
          {f.enabled && link && (
            <>
              <SectionTitle>보낼 링크</SectionTitle>
              <Card className="mb-3">
                <p className="mb-3 rounded-xl bg-card2 p-3 font-mono text-[13px] break-all select-all">{link}</p>
                <div className="flex gap-2">
                  {'share' in navigator && (
                    <Btn className="flex-1" icon={Share2} onClick={share}>
                      카톡 등으로 보내기
                    </Btn>
                  )}
                  <Btn className="flex-1" variant="line" icon={Copy} onClick={copy}>
                    복사
                  </Btn>
                </div>
                <div className="mt-2 flex gap-2">
                  <a href={link} target="_blank" rel="noreferrer" className="press flex h-12 flex-1 items-center justify-center gap-1.5 rounded-2xl border border-line font-semibold">
                    <ExternalLink className="size-[18px]" /> 미리 보기
                  </a>
                  <Btn
                    className="flex-1"
                    variant="line"
                    icon={RefreshCw}
                    disabled={busy}
                    onClick={() => confirm('새 링크로 바꿀까요? 예전에 보낸 링크는 더 이상 열리지 않아요.') && update({ renew: true })}
                  >
                    새 링크로
                  </Btn>
                </div>
              </Card>
            </>
          )}
        </>
      )}
    </SubPage>
  )
}
