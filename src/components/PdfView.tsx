// 앱 안 PDF 보기 (pdf.js). 휴대폰에 저장된 파일이면 인터넷 없이도 보여요.
// 쪽마다 화면 폭에 맞춰 그리고, [－][＋]로 확대해요 (확대하면 옆으로 밀어서 봄).
import { useEffect, useRef, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { PDF_OPTS, loadPdfjs } from '../lib/pdfjs'

const ZOOMS = [1, 1.5, 2, 3]

export default function PdfView({ url }: { url: string }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [error, setError] = useState(false)
  const [zoom, setZoom] = useState(0)
  const [page, setPage] = useState(1)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    let loaded: PDFDocumentProxy | null = null
    setDoc(null)
    setError(false)
    let task: { promise: Promise<PDFDocumentProxy>; destroy: () => Promise<void> } | null = null
    // 한글·일본어 등 글꼴이 PDF 안에 없을 때 쓰는 자료(PDF_OPTS)는 빌드 때 dist/pdfjs 로 복사됨
    loadPdfjs()
      .then((pdfjs) => {
        if (cancelled) throw new Error('cancelled')
        task = pdfjs.getDocument({ url, ...PDF_OPTS, withCredentials: true })
        return task.promise
      })
      .then(
      (d) => {
        loaded = d
        if (cancelled) void d.destroy()
        else setDoc(d)
      },
      () => !cancelled && setError(true),
    )
    return () => {
      cancelled = true
      void task?.destroy()
      void loaded?.destroy()
    }
  }, [url])

  // 지금 보고 있는 쪽 번호
  const onScroll = () => {
    const el = box.current
    if (!el) return
    const pages = el.querySelectorAll<HTMLElement>('[data-page]')
    const mid = el.scrollTop + el.clientHeight / 3
    let cur = 1
    pages.forEach((p) => {
      if (p.offsetTop <= mid) cur = Number(p.dataset.page)
    })
    setPage(cur)
  }

  if (error)
    return <p className="grid h-full place-items-center px-6 text-center text-white/70">PDF를 열지 못했어요. 위의 "다른 앱으로 열기"를 눌러 보세요.</p>
  if (!doc) return <p className="grid h-full place-items-center text-white/70">PDF 여는 중…</p>

  return (
    <div className="relative h-full">
      <div ref={box} onScroll={onScroll} className="h-full overflow-auto bg-[#2b2b2b] px-2 py-3">
        {Array.from({ length: doc.numPages }, (_, i) => (
          <PdfPage key={i} doc={doc} n={i + 1} zoom={ZOOMS[zoom]} />
        ))}
      </div>
      <div className="absolute right-3 bottom-3 flex items-center gap-1 rounded-full bg-black/70 p-1 text-white">
        <span className="px-2 text-[13px] tabular">
          {page} / {doc.numPages}쪽
        </span>
        <button aria-label="작게" disabled={zoom === 0} onClick={() => setZoom((z) => Math.max(0, z - 1))} className="grid size-10 place-items-center rounded-full disabled:opacity-30">
          <Minus className="size-5" />
        </button>
        <button aria-label="크게" disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))} className="grid size-10 place-items-center rounded-full disabled:opacity-30">
          <Plus className="size-5" />
        </button>
      </div>
    </div>
  )
}

function PdfPage({ doc, n, zoom }: { doc: PDFDocumentProxy; n: number; zoom: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  const [visible, setVisible] = useState(n <= 2)

  // 화면 가까이 온 쪽만 그림 (쪽이 많아도 가볍게)
  useEffect(() => {
    const el = wrap.current
    if (!el || visible) return
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setVisible(true), { rootMargin: '600px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [visible])

  useEffect(() => {
    let cancelled = false
    let task: { cancel: () => void; promise: Promise<void> } | null = null
    void doc.getPage(n).then((p) => {
      if (cancelled) return
      const base = p.getViewport({ scale: 1 })
      const width = (wrap.current?.parentElement?.clientWidth ?? 360) - 16
      const cssScale = (width / base.width) * zoom
      const vp = p.getViewport({ scale: cssScale })
      setSize({ w: vp.width, h: vp.height })
      if (!visible || !canvas.current) return
      const dpr = Math.min(window.devicePixelRatio || 1, 3)
      const c = canvas.current
      c.width = Math.floor(vp.width * dpr)
      c.height = Math.floor(vp.height * dpr)
      const ctx = c.getContext('2d')
      if (!ctx) return
      task = p.render({ canvasContext: ctx, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined })
      task.promise.catch(() => {})
    })
    return () => {
      cancelled = true
      task?.cancel()
    }
  }, [doc, n, zoom, visible])

  return (
    <div ref={wrap} data-page={n} className="mx-auto mb-3 bg-white shadow-lg" style={size ? { width: size.w, height: size.h } : { width: '100%', aspectRatio: '1 / 1.414' }}>
      <canvas ref={canvas} style={size ? { width: size.w, height: size.h } : undefined} className="block" />
    </div>
  )
}
