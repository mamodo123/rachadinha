import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, deleteField, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore'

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
