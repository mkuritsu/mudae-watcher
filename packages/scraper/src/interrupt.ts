import { errorMessage, log, sleep } from "./util.ts";

const EXIT_CODES = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 } as const;
const CLEANUP_TIMEOUT_MS = 5000;

type Cleanup = () => Promise<void>;

const cleanups = new Set<Cleanup>();
let interrupted = false;

export function onInterrupt(cleanup: Cleanup): () => void {
  cleanups.add(cleanup);
  return () => {
    cleanups.delete(cleanup);
  };
}

async function runCleanups(): Promise<void> {
  for (const cleanup of [...cleanups].toReversed()) {
    try {
      await cleanup();
    } catch (error) {
      log(`  cleanup failed: ${errorMessage(error)}`);
    }
  }
}

async function stop(exitCode: number): Promise<void> {
  if (interrupted) {
    return;
  }
  interrupted = true;
  log("Interrupted; stopping");
  await Promise.race([runCleanups(), sleep(CLEANUP_TIMEOUT_MS)]);
  process.exit(exitCode);
}

export function exitOnSignals(): void {
  for (const [signal, exitCode] of Object.entries(EXIT_CODES)) {
    process.on(signal, () => void stop(exitCode));
  }
}
