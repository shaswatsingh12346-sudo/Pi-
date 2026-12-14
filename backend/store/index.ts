import { config } from '../config.ts';
import { FileStore } from './fileStore.ts';
import { FirestoreStore } from './firestoreStore.ts';
import type { Store } from './types.ts';

export type { Store } from './types.ts';
export { FileStore } from './fileStore.ts';
export { FirestoreStore } from './firestoreStore.ts';

let storeInstance: Store | null = null;

export function getStore(): Store {
  if (storeInstance) return storeInstance;
  if (config.firebaseServiceAccount) {
    storeInstance = new FirestoreStore(config.firebaseServiceAccount);
  } else {
    storeInstance = new FileStore(config.dataFilePath);
  }
  return storeInstance;
}

export function setStoreForTesting(customStore: Store): void {
  storeInstance = customStore;
}
