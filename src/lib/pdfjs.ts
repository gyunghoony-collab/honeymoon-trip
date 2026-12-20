// pdf.js 불러오기 (처음 쓸 때만). 뷰어와 "PDF에서 예약 정보 찾기"가 같이 씀
import type * as PdfJs from 'pdfjs-dist'

let loading: Promise<typeof PdfJs> | null = null
export function loadPdfjs() {
  loading ??= Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]).then(([pdfjs, worker]) => {
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default
    return pdfjs
  })
  return loading
}

export const PDF_OPTS = { cMapUrl: '/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdfjs/standard_fonts/' }

/** PDF 안의 글자를 쪽·줄 단위로 (사진만 있는 PDF면 빈 목록) */
export async function pdfLines(data: ArrayBuffer): Promise<Array<{ page: number; text: string }>> {
  const pdfjs = await loadPdfjs()
  const doc = await pdfjs.getDocument({ data, ...PDF_OPTS }).promise
  const out: Array<{ page: number; text: string }> = []
  try {
    for (let n = 1; n <= Math.min(doc.numPages, 10); n++) {
      const page = await doc.getPage(n)
      const tc = await page.getTextContent()
      const rows = new Map<number, Array<{ x: number; w: number; h: number; s: string }>>()
      for (const it of tc.items) {
        if (!('str' in it) || !it.str) continue
        const y = Math.round(it.transform[5] / 3) * 3 // 같은 줄로 묶기
        if (!rows.has(y)) rows.set(y, [])
        rows.get(y)!.push({ x: it.transform[4], w: it.width, h: Math.abs(it.transform[3]) || it.height || 10, s: it.str })
      }
      ;[...rows.entries()]
        .sort((a, b) => b[0] - a[0])
        .forEach(([, parts]) => {
          parts.sort((a, b) => a.x - b.x)
          // 조각 사이가 실제로 떨어져 있을 때만 띄어쓰기 (한글이 글자마다 조각으로 나오는 PDF 대비)
          let text = ''
          let end = -Infinity
          for (const p of parts) {
            if (text && p.x - end > p.h * 0.2 && !text.endsWith(' ') && !p.s.startsWith(' ')) text += ' '
            text += p.s
            end = p.x + p.w
          }
          text = text.replace(/\s+/g, ' ').trim()
          if (text) out.push({ page: n, text })
        })
    }
  } finally {
    void doc.destroy()
  }
  return out
}
