// Runs with the web app's tests (npx vitest run in the repo root)
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'

// The test environment's own WebCrypto stands in for expo-crypto's native one
const real = vi.hoisted(() => globalThis.crypto)

vi.mock('expo-crypto', () => ({
  getRandomValues: vi.fn(<T extends ArrayBufferView>(array: T) => real.getRandomValues(array as never)),
  digest: vi.fn((algorithm: string, data: BufferSource) => real.subtle.digest(algorithm, data)),
}))

const memory = new Map<string, string>()
const storage = {
  getItem: async (key: string) => memory.get(key) ?? null,
  setItem: async (key: string, value: string) => { memory.set(key, value) },
  removeItem: async (key: string) => { memory.delete(key) },
}

// The same Supabase code as the app bundles, from mobile/node_modules
async function challengeMethod(): Promise<string> {
  const { getCodeChallengeAndMethod } = await import('../../node_modules/@supabase/auth-js/dist/main/lib/helpers.js')
  const [, method] = await getCodeChallengeAndMethod(storage, 'sb-test-auth-token')
  return method
}

describe('WebCrypto for the Google sign-in', () => {
  beforeEach(() => {
    vi.resetModules()
    memory.clear()
    // As in React Native, where there is no WebCrypto
    vi.stubGlobal('crypto', undefined)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('falls back to sending the secret in plain text without it', async () => {
    expect(await challengeMethod()).toBe('plain')
  })

  it('lets Supabase hash it with SHA-256 using expo-crypto', async () => {
    await import('./webCrypto')
    const Crypto = await import('expo-crypto')
    expect(await challengeMethod()).toBe('s256')
    expect(Crypto.getRandomValues).toHaveBeenCalled()
    expect(vi.mocked(Crypto.digest).mock.calls[0][0]).toBe('SHA-256')
  })
})
