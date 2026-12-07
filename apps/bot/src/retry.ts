export type RetryPolicy = {
  attempts: number;
  minDelayMs: number;
  maxDelayMs: number;
};

export type RetryOptions = RetryPolicy & {
  shouldRetry?: ((error: unknown) => boolean) | undefined;
  onRetry?: ((error: unknown, delayMs: number) => void) | undefined;
  sleep?: ((ms: number) => Promise<void>) | undefined;
};

export function backoffDelay(failures: number, { minDelayMs, maxDelayMs }: RetryPolicy): number {
  return Math.min(minDelayMs * 2 ** failures, maxDelayMs);
}

function sleepFor(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export async function withRetry<T>(task: () => Promise<T>, options: RetryOptions): Promise<T> {
  const { attempts, shouldRetry = () => true, onRetry, sleep = sleepFor } = options;
  for (let failures = 0; ; failures += 1) {
    try {
      return await task();
    } catch (error: unknown) {
      if (failures + 1 >= attempts || !shouldRetry(error)) {
        throw error;
      }
      const delay = backoffDelay(failures, options);
      onRetry?.(error, delay);
      await sleep(delay);
    }
  }
}
