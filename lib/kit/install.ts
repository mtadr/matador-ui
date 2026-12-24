import { answer } from '@/lib/kit/api';
import { Book } from '@/lib/kit/book';

let book: Book | null = null;

/** The one sample book of this page load. */
export function sampleBook(): Book {
  book ??= new Book();
  return book;
}

/** A short pause, so loading states show the way they would with a real server. */
const pause = (signal?: AbortSignal | null) => new Promise<void>((resolve, reject) => {
  const abort = () => reject(new DOMException('The request was canceled', 'AbortError'));
  if (signal?.aborted) return abort();
  const timer = setTimeout(resolve, 60);
  signal?.addEventListener('abort', () => { clearTimeout(timer); abort(); }, { once: true });
});

/** Fired on `window` after an order, a fill, a close or a cash move. */
export const BOOK_CHANGED = 'uikit:book-changed';

let announced = 0;

function announceChanges(): void {
  if (sampleBook().version === announced) return;
  announced = sampleBook().version;
  window.dispatchEvent(new Event(BOOK_CHANGED));
}

let installed = false;

/**
 * Sends every `/api/...` request to the sample data instead of the network.
 * Everything else (the app's own files) goes through as usual.
 */
export function installSampleApi(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const network = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const request = input instanceof Request ? input : null;
    const url = new URL(request ? request.url : String(input), window.location.href);
    if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/')) return network(input, init);
    await pause(init?.signal ?? request?.signal);
    const raw = init?.body ?? (request ? await request.text() : null);
    const body = typeof raw === 'string' && raw ? JSON.parse(raw) : {};
    const response = answer(sampleBook(), (init?.method ?? request?.method ?? 'GET').toUpperCase(), url, body);
    setTimeout(announceChanges);
    return response;
  };
  // Resting orders, stops and targets are checked even while no screen asks.
  announced = sampleBook().version;
  setInterval(() => {
    sampleBook().tick();
    announceChanges();
  }, 2_000);
}
