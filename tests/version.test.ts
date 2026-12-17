// 실행: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compareVersions, isValidVersion, versionCodeOf } from '../src/lib/version.ts'

test('숫자 단위로 비교 (글자 순서가 아님)', () => {
  assert.ok(compareVersions('1.2.10', '1.2.9') > 0)
  assert.ok(compareVersions('1.10.0', '1.9.9') > 0)
  assert.ok(compareVersions('2.0.0', '1.99.99') > 0)
  assert.ok(compareVersions('1.2.9', '1.2.10') < 0)
})

test('같은 버전·자릿수 다른 경우', () => {
  assert.equal(compareVersions('1.2.0', '1.2.0'), 0)
  assert.equal(compareVersions('1.2', '1.2.0'), 0)
  assert.ok(compareVersions('1.2.1', '1.2') > 0)
  assert.equal(compareVersions('v1.2.0', '1.2.0'), 0)
})

test('이상한 값은 0으로 보고 오류 없이 비교', () => {
  assert.ok(compareVersions('1.2.0', '') > 0)
  assert.ok(compareVersions('abc', '0.0.1') < 0)
})

test('versionCode 계산: 버전이 오르면 항상 커짐', () => {
  assert.equal(versionCodeOf('1.2.0'), 10200)
  assert.equal(versionCodeOf('1.2.10'), 10210)
  const list = ['1.2.0', '1.2.1', '1.2.9', '1.2.10', '1.3.0', '1.10.0', '2.0.0']
  for (let i = 1; i < list.length; i++) assert.ok(versionCodeOf(list[i]) > versionCodeOf(list[i - 1]), list[i])
  // 지금 폰에 깔린 1.1.3 의 versionCode 는 3 (예전 방식) → 새 방식 번호가 더 커야 덮어 설치됨
  assert.ok(versionCodeOf('1.2.0') > 3)
})

test('버전 형식 검사', () => {
  assert.ok(isValidVersion('1.2.0'))
  assert.ok(!isValidVersion('1.2'))
  assert.ok(!isValidVersion('1.100.0'))
  assert.ok(!isValidVersion('1.2.x'))
})
