declare global {
  namespace App {
    type OwnerContext = import('./lib/server/auth/service.js').OwnerContext;
    interface Locals {
      owner: OwnerContext | null;
    }
  }
}
export {};
