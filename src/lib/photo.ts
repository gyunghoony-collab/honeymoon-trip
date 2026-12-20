// 사진을 휴대폰에서 미리 줄여서(긴 변 최대 2000px) 저장 공간과 데이터를 아낍니다.
export async function compressImage(file: File, max = 2000, quality = 0.85): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
    if (scale === 1 && file.type === 'image/jpeg' && file.size < 1_500_000) return file
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
    bmp.close()
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', quality))
    return blob && blob.size < file.size ? blob : file
  } catch {
    return file
  }
}

/** 파일 고르기 창을 열어 고른 파일들을 돌려줍니다. */
export function pickFiles(accept = 'image/*,application/pdf', multiple = true): Promise<File[]> {
  return new Promise((resolve) => {
    // 화면에 붙여 둬야 고른 뒤 신호(change)를 놓치지 않음 (붙이지 않으면 일부 브라우저에서 사라짐)
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.multiple = multiple
    input.style.display = 'none'
    document.body.appendChild(input)
    const done = (files: File[]) => {
      input.remove()
      resolve(files)
    }
    input.addEventListener('change', () => done(Array.from(input.files ?? [])), { once: true })
    input.addEventListener('cancel', () => done([]), { once: true })
    input.click()
  })
}
