// 비상 정보: 분실·사고 때 한 화면에서 바로 전화. 인터넷 없이도 열려요.
// 우리가 적은 연락처는 "메모·연락처"의 연락처와 같은 곳에 저장돼요 (어느 쪽에서 고쳐도 같이 바뀜).
import { useState } from 'react'
import { toast } from 'sonner'
import { Phone, Plus } from 'lucide-react'
import { saveItem, useItems } from '../lib/db'
import { useTrip } from '../lib/trip'
import { langFor } from '../components/ShowCard'
import { Btn, Card, Field, SectionTitle, Sheet, SubPage, cx } from '../components/ui'

type Embassy = { name: string; where: string; tel: string }
// 대표번호 (외교부 해외안전여행·대사관 누리집 기준). 바뀔 수 있어 화면 아래에 확인 안내를 둡니다.
const EMBASSY: Record<string, Embassy> = {
  이탈리아어: { name: '주이탈리아 대한민국 대사관', where: '로마 · 대표번호', tel: '+39 06 802461' },
  프랑스어: { name: '주프랑스 대한민국 대사관', where: '파리 · 대표번호', tel: '+33 1 4753 0101' },
}

const PHONE = /\+?\d[\d \t().-]{5,}\d/
const telOf = (s?: string) => (s?.match(PHONE)?.[0] ?? '').trim()
const href = (tel: string) => `tel:${tel.replace(/[^\d+]/g, '')}`

function CallRow({ title, sub, tel, tone }: { title: string; sub?: string; tel: string; tone?: 'red' }) {
  return (
    <div className="flex items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="font-bold">{title}</p>
        {sub && <p className="text-[13px] leading-snug whitespace-pre-line text-sub">{sub}</p>}
      </div>
      {tel && (
        <a
          href={href(tel)}
          className={cx('press flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-[14px] font-bold', tone === 'red' ? 'bg-[#c0392b] text-white' : 'bg-ok-soft text-ok')}
        >
          <Phone className="size-4" /> 전화
        </a>
      )}
    </div>
  )
}

export function EmergencyPage({ onClose }: { onClose: () => void }) {
  const { trip, tripId } = useTrip()
  const notes = useItems('note', tripId)
  const bookings = useItems('booking', tripId)
  const [adding, setAdding] = useState(false)
  const domestic = trip.data.currency === 'KRW'
  const langs = [...new Set(trip.data.cities.map((c) => langFor(c).name))]
  const embassies = langs.map((l) => EMBASSY[l]).filter(Boolean)
  // 이미 위에 나오는 112·영사콜센터는 우리 연락처 목록에서 뺌
  const contacts = (notes ?? []).filter((n) => n.data.kind === 'contact' && !/^(112|\+?82\s?2\s?3210\s?0404)/.test(n.data.body.replace(/-/g, ' ').trim()))
  const insurance = (bookings ?? []).filter((b) => b.data.type === 'insurance')

  return (
    <SubPage title="비상 정보" onClose={onClose}>
      <Card className="mb-3 !bg-[#fdecea]">
        <p className="font-bold text-[#c0392b]">🚨 긴급 (경찰·구급·화재)</p>
        {domestic ? (
          <>
            <CallRow title="경찰 112" tel="112" tone="red" />
            <CallRow title="구급·화재 119" tel="119" tone="red" />
          </>
        ) : (
          <div className="flex items-center gap-3 pt-1">
            <span className="text-[40px] leading-none font-black text-[#c0392b]">112</span>
            <span className="flex-1 text-[13px] text-sub">유럽 어디서나 무료 · 영어로 "Emergency"</span>
            <a href="tel:112" className="press flex h-10 items-center gap-1.5 rounded-xl bg-[#c0392b] px-3.5 text-[14px] font-bold text-white">
              <Phone className="size-4" /> 전화
            </a>
          </div>
        )}
      </Card>

      {!domestic && (
        <Card className="mb-3 divide-y divide-line !py-1">
          <CallRow title="외교부 영사콜센터" sub="24시간 한국어 · 여권 분실·사고·통역" tel="+82 2 3210 0404" />
          {embassies.map((e) => (
            <CallRow key={e.name} title={e.name} sub={e.where} tel={e.tel} />
          ))}
        </Card>
      )}

      <SectionTitle right={<Btn small variant="soft" icon={Plus} onClick={() => setAdding(true)}>추가</Btn>}>우리가 적은 연락처</SectionTitle>
      <Card className="mb-3 divide-y divide-line !py-1">
        {insurance.map((b) => (
          <CallRow key={b.id} title={`여행자 보험 · ${b.data.title}`} sub={[b.data.code && `증권번호 ${b.data.code}`, b.data.memo].filter(Boolean).join('\n')} tel={telOf(b.data.memo) || telOf(b.data.code)} />
        ))}
        {contacts.map((n) => (
          <CallRow key={n.id} title={n.data.title} sub={n.data.body.trim()} tel={telOf(n.data.body)} />
        ))}
        {!insurance.length && !contacts.length && (
          <p className="py-4 text-[14px] leading-relaxed text-sub">
            카드사 해외 분실신고 번호, 보험사 긴급지원 번호, 숙소 전화 등을 [추가]로 적어 두세요. 카드 번호 자체는 적지 마세요.
          </p>
        )}
      </Card>

      <p className="px-1 text-[12px] leading-relaxed text-faint">
        인터넷이 없어도 이 화면은 열려요. 대사관 번호는 바뀔 수 있으니 출발 전 외교부 해외안전여행(0404.go.kr)에서 한 번 확인해 주세요.
      </p>
      <AddContact open={adding} onClose={() => setAdding(false)} tripId={tripId} />
    </SubPage>
  )
}

function AddContact({ open, onClose, tripId }: { open: boolean; onClose: () => void; tripId: string }) {
  const [title, setTitle] = useState('')
  const [tel, setTel] = useState('')
  const [memo, setMemo] = useState('')
  const save = async () => {
    if (!title.trim() || !tel.trim()) return toast.error('이름과 전화번호를 적어 주세요.')
    if (/\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}/.test(tel + memo)) return toast.error('카드 번호처럼 보여요. 카드 번호는 적지 말아 주세요.')
    await saveItem('note', tripId, { kind: 'contact', title: title.trim(), body: [tel.trim(), memo.trim()].filter(Boolean).join('\n'), pinned: true })
    setTitle('')
    setTel('')
    setMemo('')
    onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} title="연락처 추가">
      <Field label="이름">
        <input className="field" value={title} placeholder="예: ○○카드 분실신고 (경훈)" onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="전화번호" hint="해외에서 걸 때 번호 (예: +82 2 1234 5678)">
        <input className="field tabular" inputMode="tel" value={tel} onChange={(e) => setTel(e.target.value)} />
      </Field>
      <Field label="메모 (선택)">
        <input className="field" value={memo} placeholder="예: 24시간, 한국어 가능" onChange={(e) => setMemo(e.target.value)} />
      </Field>
      <Btn block onClick={save}>
        저장
      </Btn>
    </Sheet>
  )
}
