// 휴대폰에 미리 받아 둘 사진·파일 목록: 예약 바우처, OOTD, 앨범(하루 한 줄) 사진
export const FILE_KINDS = ['booking', 'outfit', 'diary']

export function fileIds(items: Array<{ data: unknown; deleted?: boolean }>): string[] {
  const ids = new Set<string>()
  for (const it of items) {
    if (it.deleted) continue
    const d = it.data as { files?: string[]; photos?: string[] }
    for (const f of [...(d.files ?? []), ...(d.photos ?? [])]) ids.add(f)
  }
  return [...ids]
}

/** 서버가 받지 않는 파일(형식·크기)이라 다시 보내도 소용없는 응답인지 */
export const isRejected = (status: number) => status === 400 || status === 413 || status === 415
