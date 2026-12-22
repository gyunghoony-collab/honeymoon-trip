export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; raw?: Blob } = {}): Promise<T> {
  const headers: Record<string, string> = { 'x-hm': '1' }
  let body: BodyInit | undefined
  if (opts.raw) {
    body = opts.raw
    headers['content-type'] = opts.raw.type || 'application/octet-stream'
  } else if (opts.body !== undefined) {
    body = JSON.stringify(opts.body)
    headers['content-type'] = 'application/json'
  }
  // 신호가 약해 응답이 없을 때 한없이 기다리지 않게 (사진·파일 올리기는 더 길게)
  const signal = AbortSignal.timeout(opts.raw ? 120_000 : 30_000)
  let res: Response
  let data: any
  try {
    res = await fetch(path, { method: opts.method ?? (body ? 'POST' : 'GET'), headers, body, credentials: 'same-origin', signal })
    const isJson = res.headers.get('content-type')?.includes('json')
    data = isJson ? await res.json() : undefined
  } catch {
    throw new Error('인터넷이 약해요. 연결되면 다시 해 주세요.')
  }
  if (!res.ok) throw new ApiError(res.status, data?.error || data?.message || `요청 실패 (${res.status})`)
  return data as T
}
