import type { FirebaseOptions } from 'firebase/app'

/**
 * Config web do Firebase. Não é segredo: quem protege os dados é o firestore.rules.
 * Enquanto for null, o app funciona em modo local (só neste navegador).
 */
export const firebaseConfig: FirebaseOptions | null =
  import.meta.env.VITE_EMULATOR ? { projectId: 'demo-racha', apiKey: 'demo' } : {
    projectId: 'rachadinha-wcgg6',
    appId: '1:716084171803:web:eb1c82bab28fd44528d4be',
    apiKey: 'AIzaSyDFWHPQ4RHoi4WyvYR5wHf0v1qBk9rqM8o',
    authDomain: 'rachadinha-wcgg6.firebaseapp.com',
    messagingSenderId: '716084171803',
  }
