import type { DspWorkerRequest, DspWorkerResponse } from './dspWorker';

/**
 * Non-blocking Web Worker client with latest-request-wins cancellation
 * so UI slider drags remain smooth and responsive.
 */
export class DspWorkerClient {
  private worker: Worker;
  private nextId = 1;
  private pendingResolve: ((res: DspWorkerResponse) => void) | null = null;
  private pendingReject: ((err: Error) => void) | null = null;
  private activeRequestId = 0;

  constructor() {
    this.worker = new Worker(new URL('./dspWorker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker.onmessage = (event: MessageEvent<DspWorkerResponse>) => {
      if (event.data.requestId !== this.activeRequestId) {
        return; // Discard stale response from superseded slider change
      }
      const resolve = this.pendingResolve;
      this.pendingResolve = null;
      this.pendingReject = null;
      resolve?.(event.data);
    };
    this.worker.onerror = (err) => {
      const reject = this.pendingReject;
      this.pendingResolve = null;
      this.pendingReject = null;
      reject?.(new Error(err.message || 'DSP Worker execution error'));
    };
  }

  public compute(
    payload: Omit<DspWorkerRequest, 'requestId'>,
  ): Promise<DspWorkerResponse> {
    const requestId = this.nextId++;
    this.activeRequestId = requestId;

    return new Promise<DspWorkerResponse>((resolve, reject) => {
      this.pendingResolve = resolve;
      this.pendingReject = reject;
      this.worker.postMessage({ ...payload, requestId });
    });
  }

  public dispose(): void {
    this.worker.terminate();
  }
}
