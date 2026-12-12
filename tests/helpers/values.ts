import assert from 'node:assert/strict'
import {record} from '../../server/input.ts'
import type {Input} from '../../server/types.ts'

export function required<T>(value:T|null|undefined):T {
  assert.ok(value!=null,'Expected a value')
  return value
}
export function object(value:unknown):Input {
  assert.ok(record(value),'Expected an object')
  return value
}
export function array(value:unknown):unknown[] {
  assert.ok(Array.isArray(value),'Expected a list')
  return value
}
export function rows(value:unknown):Input[] {
  assert.ok(Array.isArray(value) && value.every(record),'Expected a list of objects')
  return value
}
export function text(value:unknown):string {
  assert.ok(typeof value==='string','Expected text')
  return value
}
