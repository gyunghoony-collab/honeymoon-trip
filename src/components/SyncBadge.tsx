import { Cloud, CloudOff, LoaderCircle, TriangleAlert } from 'lucide-react'
import { syncNow, useSyncState } from '../lib/sync'
import { toast } from 'sonner'

/** 화면 오른쪽 위의 작은 동기화 표시 */
export function SyncBadge() {
  const s = useSyncState()
  let icon = <Cloud className="size-[18px]" />
  let text = ''
  let tone = 'text-faint'
  if (!s.online) {
    icon = <CloudOff className="size-[18px]" />
    text = s.pending ? `오프라인 · ${s.pending}개 대기` : '오프라인'
    tone = 'text-warn'
  } else if (s.syncing) {
    icon = <LoaderCircle className="size-[18px] animate-spin" />
  } else if (s.error) {
    icon = <TriangleAlert className="size-[18px]" />
    text = '동기화 오류'
    tone = 'text-warn'
  } else if (s.pending) {
    text = `${s.pending}개 대기`
  }
  return (
    <button
      aria-label="동기화 상태"
      onClick={() => {
        if (!s.online) toast('인터넷이 없어도 그대로 쓰시면 돼요. 연결되면 자동으로 맞춰져요.')
        else if (s.error) toast.error(`동기화 오류: ${s.error}`)
        void syncNow()
      }}
      className={`press flex h-9 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold ${tone}`}
    >
      {icon}
      {text}
    </button>
  )
}
