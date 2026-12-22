import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileIds, isRejected } from '../src/lib/files.ts'

test('예약·OOTD·앨범의 파일을 겹치지 않게 모으고, 지운 항목은 뺀다', () => {
  const ids = fileIds([
    { data: { files: ['f1', 'f2'] } },
    { data: { photos: ['f2', 'f3'] } },
    { data: { photos: ['f4'] }, deleted: true },
    { data: {} },
  ])
  assert.deepEqual(ids, ['f1', 'f2', 'f3'])
})

test('형식·크기 거절만 다시 보내지 않는다 (로그인 만료·서버 오류는 다시 시도)', () => {
  assert.deepEqual([400, 413, 415].map(isRejected), [true, true, true])
  assert.deepEqual([401, 500, 502].map(isRejected), [false, false, false])
})
