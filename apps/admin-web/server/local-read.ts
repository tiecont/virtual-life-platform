// Bound open descriptors, preserve input order and propagate corrupt entries.
// Skip a serial event-loop round trip per asset without launching an entire
// library's worth of filesystem operations at once.
export async function readInBatches<T, R>(
  entries: readonly T[],
  width: number,
  read: (entry: T) => Promise<R>,
): Promise<R[]> {
  if (!Number.isSafeInteger(width) || width < 1) throw new RangeError('Invalid read concurrency');
  const result: R[] = [];
  for (let i = 0; i < entries.length; i += width) {
    result.push(...(await Promise.all(entries.slice(i, i + width).map(read))));
  }
  return result;
}
