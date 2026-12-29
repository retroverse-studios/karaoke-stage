/**
 * Services Module
 * 
 * Re-exports the storage service interface and default implementation.
 * For another platform, swap indexedDBStorage with a different implementation.
 */

export * from './storage';
export { indexedDBStorage as storage } from './IndexedDBStorage';
