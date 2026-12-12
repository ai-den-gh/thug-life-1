/**
 * Player accounts and cloud saves on Firebase (Google sign-in + Firestore).
 *
 * Off unless the VITE_FIREBASE_* variables are set (see .env.example), in which case the Firebase SDK
 * is loaded on demand: the game never waits on it, and plays exactly as before without it.
 *
 * Firestore layout (rules in firestore.rules: each player reads and writes only their own data):
 *   users/{uid}               { name, email, photo, createdAt, lastSeen, endings: { BROTHERS: true, ... } }
 *   users/{uid}/saves/{slot}  { version, savedAt, label, state }   slot = auto | slot1 | slot2 | slot3
 */
import type { FirebaseApp } from 'firebase/app';
import type { Auth, User } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import type { SaveData, SlotId } from '../core/saveSystem';

const env = import.meta.env;
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
};

const slotDoc = (slot: SlotId): string => (slot === 'auto' ? 'auto' : `slot${slot}`);
export const ALL_SLOTS: SlotId[] = ['auto', 1, 2, 3];

type Listener = (user: { name: string; email: string | null } | null) => void;

class Cloud {
  /** True when a Firebase project is configured for this build. */
  readonly enabled = !!(config.apiKey && config.projectId && config.appId);
  user: User | null = null;
  private app?: FirebaseApp;
  private auth?: Auth;
  private db?: Firestore;
  private ready?: Promise<void>;
  private listeners: Listener[] = [];
  /** Called after sign-in with the player's cloud saves, to merge into the local ones. */
  onCloudSaves?: (saves: Partial<Record<string, SaveData>>) => void;

  /** Start Firebase (once) and pick up a returning player's session. */
  init(): Promise<void> {
    if (!this.enabled) return Promise.resolve();
    this.ready ??= (async () => {
      const [{ initializeApp }, authMod, fs] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore')]);
      this.app = initializeApp(config as Record<string, string>);
      this.auth = authMod.getAuth(this.app);
      this.db = fs.getFirestore(this.app);
      authMod.onAuthStateChanged(this.auth, (u) => {
        this.user = u;
        this.emit();
        if (u) void this.onSignedIn(u);
      });
    })().catch((e) => { console.warn('[cloud] Firebase failed to start', e); });
    return this.ready;
  }

  onChange(fn: Listener): () => void {
    this.listeners.push(fn);
    fn(this.publicUser());
    return () => { this.listeners = this.listeners.filter((l) => l !== fn); };
  }

  private publicUser(): { name: string; email: string | null } | null {
    return this.user ? { name: this.user.displayName ?? this.user.email ?? 'Player', email: this.user.email } : null;
  }

  private emit(): void { for (const l of this.listeners) l(this.publicUser()); }

  async signIn(): Promise<void> {
    await this.init();
    if (!this.auth) return;
    const { GoogleAuthProvider, signInWithPopup } = await import('firebase/auth');
    try {
      await signInWithPopup(this.auth, new GoogleAuthProvider());
    } catch (e) {
      console.warn('[cloud] sign-in cancelled or failed', e);
    }
  }

  async signOut(): Promise<void> {
    if (!this.auth) return;
    const { signOut } = await import('firebase/auth');
    await signOut(this.auth);
  }

  /** On sign-in: create or refresh the player's record, then hand their saves to the game. */
  private async onSignedIn(u: User): Promise<void> {
    if (!this.db) return;
    const { doc, getDoc, setDoc, collection, getDocs, serverTimestamp } = await import('firebase/firestore');
    try {
      const ref = doc(this.db, 'users', u.uid);
      const snap = await getDoc(ref);
      await setDoc(ref, {
        name: u.displayName ?? null,
        email: u.email ?? null,
        photo: u.photoURL ?? null,
        lastSeen: serverTimestamp(),
        ...(snap.exists() ? {} : { createdAt: serverTimestamp() }),
      }, { merge: true });
      const saves: Partial<Record<string, SaveData>> = {};
      const all = await getDocs(collection(this.db, 'users', u.uid, 'saves'));
      all.forEach((d) => { saves[d.id] = d.data() as SaveData; });
      this.onCloudSaves?.(saves);
    } catch (e) {
      console.warn('[cloud] could not load the player record', e);
    }
  }

  /** Mirror one save slot to the cloud (fire and forget). */
  async pushSave(slot: SlotId, data: SaveData | null): Promise<void> {
    if (!this.db || !this.user) return;
    const { doc, setDoc, deleteDoc } = await import('firebase/firestore');
    const ref = doc(this.db, 'users', this.user.uid, 'saves', slotDoc(slot));
    try {
      if (data) await setDoc(ref, JSON.parse(JSON.stringify(data)));
      else await deleteDoc(ref);
    } catch (e) {
      console.warn('[cloud] save failed', e);
    }
  }

  /** Record an ending the player has seen. */
  async recordEnding(id: string): Promise<void> {
    if (!this.db || !this.user) return;
    const { doc, setDoc, serverTimestamp } = await import('firebase/firestore');
    try {
      await setDoc(doc(this.db, 'users', this.user.uid), { endings: { [id]: true }, lastSeen: serverTimestamp() }, { merge: true });
    } catch (e) {
      console.warn('[cloud] could not record the ending', e);
    }
  }
}

export const cloud = new Cloud();
export { slotDoc };
