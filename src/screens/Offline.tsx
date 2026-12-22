// 오프라인 저장: 이 휴대폰에 인터넷 없이 볼 내용이 얼마나 저장됐는지
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, CircleAlert, CloudCheck, Download, LoaderCircle } from 'lucide-react'
import { toast } from 'sonner'
import { db, useMeta } from '../lib/db'
import { saveLocalNames, useSavedNames, useWantedNames } from '../lib/localName'
import { isSaved } from '../lib/placeLang'
import { FILE_KINDS, fileIds } from '../lib/files'
import { saveMaps, useMapState, useTripCities } from '../lib/offlineMaps'
import { syncFiles, syncNow, useSyncState } from '../lib/sync'
import { useTiles } from '../lib/tiles'
import { Btn, Card, Progress, SubPage, cx } from '../components/ui'

export function OfflinePage({ onClose }: { onClose: () => void }) {
  const sync = useSyncState()
  const lastSync = useMeta<number>('lastSync')
  const tiles = useTiles()
  const cities = useTripCities()
  const maps = useMapState()
  const wanted = useWantedNames()
  const names = useSavedNames()
  const nameDone = wanted.filter((w) => isSaved(names[w.key], Date.now())).length
  const [busy, setBusy] = useState(false)
  const files = useLiveQuery(async () => {
    const ids = fileIds(await db.items.where('kind').anyOf(FILE_KINDS).toArray())
    const have = new Set(await db.blobs.toCollection().primaryKeys())
    return { total: ids.length, have: ids.filter((id) => have.has(id)).length }
  }, [])
  // 앱 화면이 휴대폰에 저장되어 인터넷 없이 열리는 상태인지
  const app = useLiveQuery(async () => (await caches.keys()).some((k) => k.includes('precache')), [])

  const save = async () => {
    if (!navigator.onLine) return toast.error('인터넷이 연결된 곳에서 눌러 주세요')
    setBusy(true)
    await syncNow()
    await syncFiles()
    await saveLocalNames(wanted)
    await saveMaps(cities, tiles)
    setBusy(false)
  }

  const mapDone = cities.filter((c) => maps.saved[c.name]).length
  const items = [
    { title: '앱 화면', ok: !!app, sub: app ? '저장됨' : '저장 중이에요' },
    {
      title: '일정·예약',
      ok: !!lastSync && !sync.pending,
      sub: sync.pending
        ? `못 보낸 변경 ${sync.pending}개 · 연결되면 자동으로 보내요`
        : lastSync
          ? `저장됨 · ${new Date(lastSync).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })} 기준`
          : '아직 못 받았어요',
    },
    { title: '바우처·사진', ok: !!files && files.have === files.total, sub: !files ? '확인 중' : files.total ? `${files.have}/${files.total}개 저장됨` : '저장할 파일 없음' },
    { title: '보여 주기 카드', ok: nameDone === wanted.length, sub: wanted.length ? `현지 말 이름 ${nameDone}/${wanted.length}곳 저장됨` : '따로 받을 것 없음' },
    // 지도 키가 없으면 미리 받을 수 없으므로 점검에서 뺌 (길찾기는 구글맵 오프라인 지도로)
    ...(tiles.canPrefetch
      ? [
          {
            title: '앱 지도',
            ok: mapDone === cities.length,
            sub: maps.busy
              ? `${maps.busy.city} 받는 중 ${Math.round(maps.busy.value * 100)}%`
              : `${mapDone}/${cities.length}개 도시 저장됨${maps.failed ? ' · 일부는 실패, 다시 눌러 주세요' : ''}`,
          },
        ]
      : []),
  ]
  const done = items.filter((i) => i.ok).length
  const all = done === items.length && !sync.rejected
  const working = busy || !!maps.busy

  return (
    <SubPage title="오프라인 저장" onClose={onClose}>
      <div className={cx('rounded-[26px] p-5 text-center shadow-card', all ? 'bg-ok-soft text-ok' : 'bg-card')}>
        {working ? <LoaderCircle className="mx-auto size-12 animate-spin text-accent" /> : all ? <CloudCheck className="mx-auto size-12" /> : <CircleAlert className="mx-auto size-12 text-warn" />}
        <p className="mt-2 text-[20px] font-extrabold">{working ? '저장하는 중…' : all ? '인터넷 없이 쓸 수 있어요' : '아직 다 저장 안 됐어요'}</p>
        <p className="mt-1 text-[14px] text-sub">이 휴대폰 · {items.length}개 중 {done}개 저장됨</p>
        <Progress value={done / items.length} className="mt-3" />
      </div>

      <Card className="mt-3 divide-y divide-line !py-1">
        {items.map((i) => (
          <div key={i.title} className="flex items-center gap-3 py-3">
            <span className={cx('grid size-8 shrink-0 place-items-center rounded-full', i.ok ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn')}>
              {i.ok ? <Check className="size-4" strokeWidth={3} /> : <CircleAlert className="size-4" />}
            </span>
            <b className="shrink-0 text-[15px]">{i.title}</b>
            <span className="min-w-0 flex-1 text-right text-[13px] leading-snug text-sub">{i.sub}</span>
          </div>
        ))}
      </Card>
      {sync.rejected > 0 && (
        <p className="mt-3 rounded-2xl bg-warn-soft p-3 text-[14px] leading-snug text-warn">
          못 올린 파일 {sync.rejected}개: 상대 휴대폰에는 없어요. 사진(JPG)이나 PDF로 다시 올려 주세요.
        </p>
      )}
      <Btn block icon={Download} loading={working} onClick={save} className="mt-4">
        지금 저장하기
      </Btn>
      <p className="mt-2 text-center text-[13px] leading-snug text-sub">
        평소에는 알아서 저장돼요{tiles.canPrefetch ? ' (지도는 Wi-Fi에서만, 이 버튼은 데이터로도 받아요 · 도시당 10~25MB)' : ''}.
      </p>
      <p className="mt-5 rounded-[20px] bg-warn-soft p-4 text-[14px] leading-relaxed text-warn">
        <b>길찾기는 따로:</b> 구글맵 앱에서 가는 도시의 <b>오프라인 지도</b>를 내려받아 주세요. 앱이 대신 받을 수 없어요.{!tiles.canPrefetch && ' 앱 안 지도는 인터넷이 없으면 한 번 본 곳만 보여요.'}
      </p>
    </SubPage>
  )
}
