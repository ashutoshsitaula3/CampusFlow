package campusflow.core;

import java.util.Arrays;

/**
 * Binary min-heap over node ids [0,capacity) supporting O(log n) decrease-key.
 * Each node is in the heap at most once, so the heap never exceeds n entries
 * (the lazy-deletion alternative may hold O(m) stale entries).
 */
public final class IndexedMinHeap {
    private final int[] heap, pos;
    private final double[] key;
    private int size;

    public IndexedMinHeap(int capacity) {
        heap = new int[capacity]; pos = new int[capacity]; key = new double[capacity];
        Arrays.fill(pos, -1);
    }
    public boolean isEmpty() { return size == 0; }
    public int size() { return size; }
    public boolean contains(int v) { return pos[v] >= 0; }
    public double peekKey() { return key[heap[0]]; }

    public void clear() { for (int i = 0; i < size; i++) pos[heap[i]] = -1; size = 0; }

    /** Inserts v, or lowers its key if already present and the new key is smaller. */
    public void offer(int v, double k) {
        if (pos[v] < 0) { key[v] = k; heap[size] = v; pos[v] = size; up(size++); }
        else if (k < key[v]) { key[v] = k; up(pos[v]); }
    }

    public int pop() {
        int top = heap[0];
        pos[top] = -1;
        int last = heap[--size];
        if (size > 0) { heap[0] = last; pos[last] = 0; down(0); }
        return top;
    }

    private void up(int i) {
        int v = heap[i]; double k = key[v];
        while (i > 0) {
            int p = (i - 1) >>> 1, pv = heap[p];
            if (key[pv] <= k) break;
            heap[i] = pv; pos[pv] = i; i = p;
        }
        heap[i] = v; pos[v] = i;
    }

    private void down(int i) {
        int v = heap[i]; double k = key[v];
        for (;;) {
            int c = 2 * i + 1;
            if (c >= size) break;
            if (c + 1 < size && key[heap[c + 1]] < key[heap[c]]) c++;
            if (key[heap[c]] >= k) break;
            heap[i] = heap[c]; pos[heap[i]] = i; i = c;
        }
        heap[i] = v; pos[v] = i;
    }
}
