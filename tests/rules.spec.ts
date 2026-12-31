import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, deleteField, doc, getDoc, getDocs, collectionGroup, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore'

let env: RulesTestEnvironment
const id = 'abcdefghijkmnpqrstuv', base = { name: 'x', createdAt: 1, people: {}, items: {}, receipts: {}, groups: {}, payments: {} }
beforeAll(async () => { env = await initializeTestEnvironment({ projectId: 'demo-racha', firestore: { rules: readFileSync('firestore.rules', 'utf8') } }) })
afterAll(() => env.cleanup())

it('quem tem o link cria, lê, edita e apaga; ninguém lista', async () => {
  const db = env.unauthenticatedContext().firestore()
  const r = doc(db as any, 'splits', id)
  await assertFails(setDoc(doc(db as any, 'splits', 'curto'), base))
  await assertFails(setDoc(r, { ...base, lixo: 1 }))
  await assertFails(setDoc(r, { ...base, name: 'x'.repeat(81) }))
  await assertSucceeds(setDoc(r, base))
  await assertFails(getDocs(collection(db as any, 'splits')))
  await assertSucceeds(updateDoc(r, { 'items.a': { name: 'cerveja', shares: { p: 1, q: 1 } } }))
  await Promise.all([assertSucceeds(updateDoc(r, { 'items.a.shares.p': deleteField() })), assertSucceeds(updateDoc(r, { 'items.a.shares.z': 1 }))])
  expect((await getDoc(r)).data()!.items.a.shares).toEqual({ q: 1, z: 1 })
  await assertFails(updateDoc(r, { createdAt: 2 }))
  await assertFails(setDoc(doc(db as any, 'outra', id), base))
  await assertSucceeds(deleteDoc(r))
})

it('histórico só acrescenta e some com a divisão', async () => {
  const db = env.unauthenticatedContext().firestore() as any, id2 = 'bbcdefghijkmnpqrstuv'
  const r = doc(db, 'splits', id2), e = doc(r, 'log', 'e1'), log = { at: serverTimestamp(), by: 'p', name: 'Ana', lines: ['criou'] }
  await assertFails(setDoc(e, log)) // sem divisão
  const b = writeBatch(db); b.set(r, base); b.set(e, log); await assertSucceeds(b.commit())
  await assertSucceeds(getDocs(collection(r, 'log')))
  await assertFails(getDocs(collectionGroup(db, 'log')))
  await assertFails(updateDoc(e, { lines: ['outra coisa'] }))
  await assertFails(deleteDoc(e))
  await assertFails(setDoc(doc(r, 'log', 'e2'), { ...log, at: new Date(0) }))
  await assertFails(setDoc(doc(r, 'log', 'e2'), { ...log, lines: Array(41).fill('x') }))
  await assertFails(setDoc(doc(r, 'log', 'e2'), { ...log, lines: ['x'.repeat(9001)] }))
  await assertSucceeds(deleteDoc(r)); await assertSucceeds(deleteDoc(e))
})

it('item travado não muda até destravar', async () => {
  const db = env.unauthenticatedContext().firestore() as any, r = doc(db, 'splits', 'cbcdefghijkmnpqrstuv')
  await assertSucceeds(setDoc(r, { ...base, items: { x: { name: 'x', shares: { a: 1 } }, y: { name: 'y' } } }))
  await assertSucceeds(updateDoc(r, { 'items.x.shares.b': 1 })) // divisão antiga, sem locks
  await assertSucceeds(updateDoc(r, { 'locks.x': 'a', 'items.z': { name: 'z' }, 'locks.z': 'a' }))
  await assertFails(updateDoc(r, { 'items.x.shares.b': deleteField() }))
  await assertFails(updateDoc(r, { 'items.x': deleteField() }))
  await assertFails(updateDoc(r, { 'items.x.name': 'w', 'locks.x': deleteField() }))
  await assertSucceeds(updateDoc(r, { 'items.y.name': 'outro', name: 'nova' }))
  await assertSucceeds(updateDoc(r, { 'locks.x': deleteField() }))
  await assertSucceeds(updateDoc(r, { 'items.x.name': 'w' }))
})
