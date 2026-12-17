import type { ReactNode } from 'react'
import { SyncBadge } from './SyncBadge'

/** 탭 화면 맨 위 제목줄 */
export function Header({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <header className="pt-safe sticky top-0 z-10 bg-bg/95 backdrop-blur">
      <div className="mx-auto flex min-h-[60px] max-w-xl items-center gap-2 px-5 pt-2 pb-1 lg:mx-0 lg:max-w-none lg:px-8 lg:pt-6 lg:pb-3">
        <div className="min-w-0 flex-1">
          {sub && <p className="truncate text-[13px] font-semibold text-faint">{sub}</p>}
          <h1 className="truncate text-[22px] leading-tight font-extrabold lg:text-[26px]">{title}</h1>
        </div>
        {right}
        <SyncBadge />
      </div>
    </header>
  )
}
