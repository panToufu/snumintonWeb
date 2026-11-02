// A synchronous lock also catches a second click before React has rendered.
export class ActionLocks {
  private keys = new Set<string>();

  acquire(key: string) {
    if (this.keys.has(key)) return false;
    this.keys.add(key);
    return true;
  }

  release(key: string) {
    this.keys.delete(key);
  }
}

export class LatestRequest {
  private version = 0;

  begin() {
    const version = ++this.version;
    return () => version === this.version;
  }

  invalidate() {
    this.version++;
  }
}
