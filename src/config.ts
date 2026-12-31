import type { FirebaseOptions } from 'firebase/app'

/**
 * Config web do Firebase. Não é segredo: quem protege os dados é o firestore.rules.
 * Enquanto for null, o app funciona em modo local (só neste navegador).
 */
export const firebaseConfig: FirebaseOptions | null =
  import.meta.env.VITE_EMULATOR ? { projectId: 'demo-racha', apiKey: 'demo' } : null
