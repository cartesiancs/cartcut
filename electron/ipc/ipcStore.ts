import Store from "electron-store";
import { isProtectedStoreKey } from "../lib/lockdownPolicy";
const store = new Store();

export const ipcStore = {
  // Lockdown Mode's flag has its own IPC, so main changes it and acts on it in
  // one step; written through here, the file and every gate in memory would
  // disagree until the next launch.
  set: async (event, key, value) => {
    if (isProtectedStoreKey(key)) {
      return { status: 0 };
    }
    store.set(key, value);
    return { status: 1 };
  },

  get: async (event, key) => {
    let value = store.get(key);
    if (value == undefined) {
      return { status: 0 };
    }
    return { status: 1, value: value };
  },

  delete: async (event, key) => {
    if (isProtectedStoreKey(key)) {
      return { status: 0 };
    }
    store.delete(key);
    return { status: 1 };
  },
};
