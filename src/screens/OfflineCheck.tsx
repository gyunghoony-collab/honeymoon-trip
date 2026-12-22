// 오프라인 준비 확인: 이 휴대폰에 인터넷 없이 볼 내용이 다 받아졌는지 한눈에
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Download, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { db, useMeta } from '../lib/db'
import { FILE_KINDS, fileIds } from '../lib/files'
import { syncFiles, syncNow, useSyncState } from '../lib/sync'
import { Btn, Card, SubPage, cx } from '../components/ui'

export function OfflineCheckPage({ onClose }: { onClose: () => void }) {
  const sync = useSyncState()
  const lastSync = useMeta<number>('lastSync')
  const [busy, setBusy] = useState(false)
  const files = useLiveQuery(async () => {
    const ids = fileIds(await db.items.where('kind').anyOf(FILE_KINDS).toArray())
    const have = new Set(await db.blobs.toCollection().primaryKeys())
    return { total: ids.length, have: ids.filter((id) => have.has(id)).length }
  }, [])
  // 앱 화면이 휴대폰에 저장되어 인터넷 없이 열리는 상태인지
  const app = useLiveQuery(async () => (await caches.keys()).some((k) => k.includes('precache')), [])

  const get = async () => {
    if (!navigator.onLine) return toast.error('인터넷이 연결된 곳에서 눌러 주세요')
    setBusy(true)
    await syncNow()
    await syncFiles()
    setBusy(false)
  }

  const missing = files ? files.total - files.have : 0
  return (
    <SubPage title="오프라인 준비 확인" onClose={onClose}>
      <p className="mb-4 text-[14px] leading-snug text-sub">
        출발 전과 숙소에서 <b className="text-ink">Wi-Fi</b>가 될 때 한 번씩 확인해 주세요. 두 휴대폰 각각 해야 해요.
      </p>
      <div className="space-y-2">
        <Line ok={!!app} title="앱 화면" sub={app ? '인터넷 없이도 열려요' : '아직 저장 중이에요. 잠시 뒤 다시 열어 주세요'} />
        <Line
          ok={!!lastSync && !sync.pending}
          title="일정·예약 내용"
          sub={
            sync.pending
              ? `아직 못 보낸 변경 ${sync.pending}개 (연결되면 자동으로 보내요)`
              : lastSync
                ? `${new Date(lastSync).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })}에 마지막으로 맞췄어요`
                : '아직 서버와 못 맞췄어요. 휴대폰에 저장된 내용은 볼 수 있어요'
          }
        />
        <Line
          ok={!!files && !missing}
          title="바우처·사진"
          sub={!files ? '확인하는 중…' : missing ? `${files.total}개 중 ${missing}개를 아직 못 받았어요` : `${files.total}개 모두 이 휴대폰에 있어요`}
        />
        {sync.rejected > 0 && <Line ok={false} title={`못 올린 파일 ${sync.rejected}개`} sub="형식이나 크기 때문에 상대 휴대폰에는 없어요. 사진(JPG)이나 PDF로 다시 올려 주세요" />}
      </div>
      <Btn block icon={Download} loading={busy} onClick={get} className="mt-4">
        지금 받기·맞추기
      </Btn>
      <div className="mt-5 rounded-[20px] bg-warn-soft p-4 text-[14px] leading-relaxed text-warn">
        <b className="block text-[15px]">직접 해 둘 것</b>
        · 구글맵 앱에서 밀라노·피렌체·베니스·파리 <b>오프라인 지도</b> 내려받기 (길찾기 버튼은 구글맵을 열어요)
        <br />· 바우처 PDF는 한 번씩 열어 보기
        <br />· 마지막으로 비행기 모드를 켜고 앱을 열어 보기
      </div>
    </SubPage>
  )
}

function Line({ ok, title, sub }: { ok: boolean; title: string; sub: string }) {
  return (
    <Card>
      <div className="flex items-center gap-3">
        <span className={cx('grid size-9 shrink-0 place-items-center rounded-full', ok ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn')}>
          {ok ? <Check className="size-5" strokeWidth={3} /> : <TriangleAlert className="size-5" />}
        </span>
        <div className="min-w-0">
          <b className="block text-[15px]">{title}</b>
          <span className="text-[13px] leading-snug text-sub">{sub}</span>
        </div>
      </div>
    </Card>
  )
}
