// 여러 화면에서 같이 쓰는 기본 부품 (시트·버튼·입력칸·칩·빈 화면 등)
import { Drawer } from 'vaul'
import { X, ChevronLeft, LoaderCircle, type LucideIcon } from 'lucide-react'
import { useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { useBackHandler } from '../lib/back'

const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ')
export { cx }

/** 닫히는 동안에도 마지막 내용을 보여 주기 위한 도우미 */
export function useLast<T>(v: T | null | undefined): T | null | undefined {
  const ref = useRef(v)
  if (v != null) ref.current = v
  return v ?? ref.current
}

// ── 아래에서 올라오는 시트 ─────────────────────────────
export function Sheet({
  open, onClose, title, children, footer, full, hidden,
}: {
  open: boolean
  onClose: () => void
  title?: ReactNode
  children: ReactNode
  footer?: ReactNode
  full?: boolean
  /** 위에 다른 화면(사진 크게 보기 등)을 띄우는 동안 잠깐 내려 둠. 뒤로가기 칸은 그대로 둬서 돌아왔을 때도 뒤로가기가 됩니다 */
  hidden?: boolean
}) {
  useBackHandler(open, onClose)
  return (
    <Drawer.Root open={open && !hidden} onOpenChange={(o) => !o && onClose()} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Drawer.Content
          aria-describedby={undefined}
          className={cx(
            'fixed inset-x-0 bottom-0 z-50 mx-auto flex max-w-xl flex-col rounded-t-[26px] bg-card outline-none lg:left-[248px]',
            full ? 'h-[94dvh]' : 'max-h-[94dvh]',
          )}
        >
          <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-line" />
          <div className="flex shrink-0 items-center justify-between gap-2 px-5 pt-2 pb-2">
            <Drawer.Title className="text-[19px] font-bold">{title}</Drawer.Title>
            <IconBtn icon={X} label="닫기" onClick={onClose} />
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-5">
            <div className="flex flex-1 flex-col pb-5">{children}</div>
          </div>
          {footer && <div className="shrink-0 border-t border-line bg-card px-5 pt-3 pb-safe">{footer}</div>}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  )
}

// ── 화면 전체를 덮는 하위 화면 (더보기 → 준비물 등) ────────
export function SubPage({ title, onClose, right, children }: { title: ReactNode; onClose: () => void; right?: ReactNode; children: ReactNode }) {
  useBackHandler(true, onClose)
  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-bg fade-up lg:left-[248px]">
      <header className="pt-safe shrink-0 border-b border-line/60 bg-bg/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-xl items-center gap-1 px-2 lg:mx-0 lg:h-16 lg:max-w-4xl lg:px-6">
          <IconBtn icon={ChevronLeft} label="뒤로" onClick={onClose} />
          <h1 className="flex-1 truncate text-[18px] font-bold">{title}</h1>
          {right}
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-xl px-4 pt-4 pb-28 lg:mx-0 lg:max-w-4xl lg:px-8">{children}</div>
      </div>
    </div>
  )
}

// ── 버튼 ───────────────────────────────────────────────
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'soft' | 'ghost' | 'danger' | 'line'
  icon?: LucideIcon
  loading?: boolean
  block?: boolean
  small?: boolean
}
export function Btn({ variant = 'primary', icon: Icon, loading, block, small, className, children, disabled, ...rest }: BtnProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cx(
        'press inline-flex items-center justify-center gap-1.5 rounded-2xl font-semibold disabled:opacity-50',
        small ? 'h-9 px-3 text-[14px]' : 'h-12 px-5 text-[16px]',
        block && 'w-full',
        variant === 'primary' && 'bg-accent text-accent-ink',
        variant === 'soft' && 'bg-accent-soft text-accent',
        variant === 'ghost' && 'text-sub',
        variant === 'line' && 'border border-line bg-card text-ink',
        variant === 'danger' && 'bg-[#c0392b14] text-[#c0392b]',
        className,
      )}
    >
      {loading ? <LoaderCircle className="size-[18px] animate-spin" /> : Icon && <Icon className="size-[18px]" />}
      {children}
    </button>
  )
}

export function IconBtn({ icon: Icon, label, onClick, className, active }: { icon: LucideIcon; label: string; onClick?: () => void; className?: string; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cx('press grid size-11 shrink-0 place-items-center rounded-full', active ? 'bg-accent-soft text-accent' : 'text-sub', className)}
    >
      <Icon className="size-[22px]" />
    </button>
  )
}

/** 화면 오른쪽 아래 둥근 추가 버튼 */
export function Fab({ onClick, label, icon: Icon }: { onClick: () => void; label: string; icon: LucideIcon }) {
  return (
    <button
      onClick={onClick}
      className="press fixed right-4 bottom-[calc(76px+env(safe-area-inset-bottom))] z-20 flex h-14 lg:right-8 lg:bottom-8 items-center gap-2 rounded-full bg-accent pr-5 pl-4 font-semibold text-accent-ink shadow-lg"
    >
      <Icon className="size-6" />
      {label}
    </button>
  )
}

// ── 입력 ───────────────────────────────────────────────
export function Field({ label, hint, children, className }: { label?: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx('mb-4 block', className)}>
      {label && <span className="mb-1.5 block text-[14px] font-semibold text-sub">{label}</span>}
      {children}
      {hint && <span className="mt-1 block text-[13px] text-faint">{hint}</span>}
    </label>
  )
}

export type ChipOption<T extends string> = { value: T; label: ReactNode; icon?: LucideIcon; color?: string }
export function Chips<T extends string>({
  value, options, onChange, scroll, className,
}: { value: T; options: ChipOption<T>[]; onChange: (v: T) => void; scroll?: boolean; className?: string }) {
  return (
    <div className={cx('flex gap-2', scroll ? 'no-scrollbar -mx-5 overflow-x-auto px-5' : 'flex-wrap', className)}>
      {options.map((o) => {
        const on = o.value === value
        const Icon = o.icon
        return (
          <button
            type="button"
            key={o.value}
            onClick={() => onChange(o.value)}
            className={cx(
              'press flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[15px] font-medium whitespace-nowrap',
              on ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-card text-ink',
            )}
          >
            {Icon && <Icon className="size-4" style={!on && o.color ? { color: o.color } : undefined} />}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** 가로 2~4칸 선택 막대 */
export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: ChipOption<T>[]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-2xl bg-card2 p-1 ring-1 ring-line">
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'h-10 flex-1 rounded-xl text-[15px] font-semibold transition-colors',
            o.value === value ? 'bg-card text-ink shadow-card' : 'text-faint',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

// ── 그 밖에 ────────────────────────────────────────────
export function Card({ children, className, onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <div onClick={onClick} className={cx('rounded-[22px] bg-card p-4 shadow-card', onClick && 'press cursor-pointer', className)}>
      {children}
    </div>
  )
}

export function Empty({ icon: Icon, title, desc, action }: { icon: LucideIcon; title: string; desc?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 grid size-16 place-items-center rounded-full bg-accent-soft text-accent">
        <Icon className="size-8" />
      </div>
      <p className="text-[17px] font-bold">{title}</p>
      {desc && <p className="mt-1.5 text-[15px] leading-relaxed text-sub">{desc}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mt-6 mb-2.5 flex items-center justify-between px-1">
      <h2 className="text-[15px] font-bold text-sub">{children}</h2>
      {right}
    </div>
  )
}

export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cx('h-2 overflow-hidden rounded-full bg-line', className)}>
      <div className="h-full rounded-full bg-ok transition-[width]" style={{ width: `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%` }} />
    </div>
  )
}

/** 카테고리 아이콘 동그라미 */
export function CatDot({ icon: Icon, color, size = 40 }: { icon: LucideIcon; color: string; size?: number }) {
  return (
    <span className="grid shrink-0 place-items-center rounded-full" style={{ width: size, height: size, background: color + '1f', color }}>
      <Icon style={{ width: size * 0.5, height: size * 0.5 }} />
    </span>
  )
}

/** 편집 창 맨 아래에 항상 보이는 저장·삭제 버튼 줄 */
export function FormActions({ children }: { children: ReactNode }) {
  return <div className="sticky bottom-0 z-[1] -mx-5 mt-auto -mb-5 flex gap-2 border-t border-line bg-card px-5 pt-3 pb-safe">{children}</div>
}
