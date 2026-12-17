// 안드로이드 앱 최신 버전: GitHub Release(releases/latest)에서 직접 읽습니다. (공개 저장소라 토큰 필요 없음)
// - 버전 정보는 5분 동안 기억해 두고(GitHub 요청 줄이기), APK 는 볼륨(DATA_DIR/apk)에 한 번 받아 두고 그대로 줍니다.
// - 받은 APK 는 크기·SHA-256 이 Release 에 적힌 값과 같을 때만 씁니다.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const REPO = 'gyunghoony-collab/honeymoon-trip'
const ASSET = 'honeymoon-trip.apk'
const DIR = join(process.env.DATA_DIR || join(process.cwd(), 'data'), 'apk')

export type Latest = { versionName: string; versionCode: number; notes: string[]; size: number; sha256: string; url: string; publishedAt: string }
type Rel = Latest & { assetUrl: string }

export function versionCodeOf(name: string) {
  const [a = 0, b = 0, c = 0] = name.replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0)
  return a * 10000 + b * 100 + c
}

let cache: { at: number; rel: Rel } | null = null
let inflight: Promise<Rel> | null = null

async function fetchRelease(): Promise<Rel> {
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'honeymoon-trip-server' },
    signal: AbortSignal.timeout(10_000),
  })
  if (!r.ok) throw new Error(`github ${r.status}`)
  const j = (await r.json()) as {
    tag_name: string
    body?: string
    published_at?: string
    assets: Array<{ name: string; size: number; digest?: string | null; browser_download_url: string }>
  }
  const name = j.tag_name.replace(/^v/i, '')
  if (!/^\d+\.\d+\.\d+$/.test(name)) throw new Error(`최신 Release 이름이 버전 형식이 아니에요: ${j.tag_name}`)
  const a = j.assets.find((x) => x.name === ASSET)
  if (!a) throw new Error('최신 Release 에 APK 가 없어요')
  return {
    versionName: name,
    versionCode: versionCodeOf(name),
    notes: (j.body ?? '').split(/\r?\n/).map((s) => s.replace(/^[-*•]\s*/, '').trim()).filter(Boolean).slice(0, 6),
    size: a.size,
    sha256: (a.digest ?? '').replace(/^sha256:/, '').toLowerCase(),
    url: '/honeymoon-trip.apk',
    publishedAt: j.published_at ?? '',
    assetUrl: a.browser_download_url,
  }
}

export async function latestRelease(): Promise<Rel> {
  if (cache && Date.now() - cache.at < 5 * 60_000) return cache.rel
  inflight ??= fetchRelease()
    .then((rel) => {
      cache = { at: Date.now(), rel }
      void apkFile().catch(() => {}) // 미리 받아 두기
      return rel
    })
    .finally(() => (inflight = null))
  try {
    return await inflight
  } catch (e) {
    if (cache) return cache.rel // GitHub 가 잠깐 안 될 땐 마지막으로 알던 정보
    throw e
  }
}

let downloading: Promise<string> | null = null

/** 최신 APK 파일 경로 (볼륨에 없으면 GitHub 에서 받아서 확인 후 저장) */
export async function apkFile(): Promise<string> {
  const rel = await latestRelease()
  const file = join(DIR, `honeymoon-trip-${rel.versionName}.apk`)
  if (existsSync(file)) return file
  downloading ??= (async () => {
    mkdirSync(DIR, { recursive: true })
    const r = await fetch(rel.assetUrl, { headers: { 'user-agent': 'honeymoon-trip-server' }, signal: AbortSignal.timeout(60_000) })
    if (!r.ok) throw new Error(`apk ${r.status}`)
    const buf = Buffer.from(await r.arrayBuffer())
    if (buf.length !== rel.size) throw new Error('APK 크기가 Release 와 달라요')
    const sha = createHash('sha256').update(buf).digest('hex')
    if (rel.sha256 && sha !== rel.sha256) throw new Error('APK 지문이 Release 와 달라요')
    if (!rel.sha256) rel.sha256 = sha // GitHub 가 지문을 안 주면 받은 파일로 계산
    const tmp = file + '.part'
    writeFileSync(tmp, buf)
    renameSync(tmp, file)
    for (const f of readdirSync(DIR)) if (f !== `honeymoon-trip-${rel.versionName}.apk`) unlinkSync(join(DIR, f)) // 옛 버전 지우기
    return file
  })().finally(() => (downloading = null))
  return downloading
}

export const readApk = (file: string) => readFileSync(file)
