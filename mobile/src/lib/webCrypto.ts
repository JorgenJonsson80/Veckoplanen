// Supabase protects the Google sign-in with the browser's WebCrypto, which
// React Native lacks. Without it, the secret that proves the sign-in was
// started on this phone is made with Math.random and sent in plain text
// (PKCE "plain" instead of "S256"). expo-crypto has the same functions natively.
import * as Crypto from 'expo-crypto'

type WebCrypto = {
  getRandomValues?: typeof Crypto.getRandomValues
  subtle?: { digest: (algorithm: string, data: BufferSource) => Promise<ArrayBuffer> }
}

const scope = globalThis as { crypto?: WebCrypto }
const webCrypto: WebCrypto = scope.crypto ?? {}
webCrypto.getRandomValues ??= Crypto.getRandomValues
webCrypto.subtle ??= { digest: (algorithm, data) => Crypto.digest(algorithm as Crypto.CryptoDigestAlgorithm, data) }
if (!scope.crypto) scope.crypto = webCrypto
