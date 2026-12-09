/** Binary min-heap keyed by a number. */
export class MinHeap<T> {
  private items: T[] = [];
  private keys: number[] = [];

  get size(): number {
    return this.items.length;
  }

  push(item: T, key: number): void {
    let i = this.items.length;
    this.items.push(item);
    this.keys.push(key);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= key) break;
      this.items[i] = this.items[p];
      this.keys[i] = this.keys[p];
      i = p;
    }
    this.items[i] = item;
    this.keys[i] = key;
  }

  pop(): T | undefined {
    const n = this.items.length;
    if (n === 0) return undefined;
    const top = this.items[0];
    const lastItem = this.items.pop() as T;
    const lastKey = this.keys.pop() as number;
    if (n > 1) {
      let i = 0;
      const len = n - 1;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= len) break;
        if (c + 1 < len && this.keys[c + 1] < this.keys[c]) c++;
        if (this.keys[c] >= lastKey) break;
        this.items[i] = this.items[c];
        this.keys[i] = this.keys[c];
        i = c;
      }
      this.items[i] = lastItem;
      this.keys[i] = lastKey;
    }
    return top;
  }
}
