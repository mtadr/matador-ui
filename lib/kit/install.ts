import { answer } from '@/lib/kit/api';
import { Book } from '@/lib/kit/book';

let book: Book | null = null;

/** The one sample book of this page load. */
export function sampleBook(): Book {
  book ??= new Book();
  return book;
}

/** How long a screen's first requests take, so its loading screen shows as it would with a real server. */
const FIRST_LOAD_MS = 800;
const LATER_MS = 60;
/** A close takes a moment, so the list shows the trades closing before they leave. */
const CLOSE_MS = 1_200;
/** Requests sent this soon after a screen opens are its first ones. */
const OPENING_MS = 300;

let screen = '';
let openedAt = 0;

/** A new page, tab, research day or account in view starts a new screen. */
function waitFor(method: string): number {
  const { pathname, search } = window.location;
  const query = new URLSearchParams(search);
  const now = [pathname, query.get('tab'), query.get('date'), sampleBook().scope].join('|');
  if (now !== screen) {
    screen = now;
    openedAt = Date.now();
  }
  return method === 'GET' && Date.now() - openedAt < OPENING_MS ? FIRST_LOAD_MS : LATER_MS;
}

const pause = (ms: number, signal?: AbortSignal | null) => new Promise<void>((resolve, reject) => {
  const abort = () => reject(new DOMException('The request was canceled', 'AbortError'));
  if (signal?.aborted) return abort();
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(timer); abort(); }, { once: true });
});

/** Lets a screen stop an answer that is still arriving. */
function stoppable(response: Response, signal?: AbortSignal | null): Response {
  if (!signal || !response.body || !response.headers.get('Content-Type')?.startsWith('text/event-stream')) return response;
  const reader = response.body.getReader();
  const stopped = () => new DOMException('The request was canceled', 'AbortError');
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      signal.addEventListener('abort', () => { controller.error(stopped()); void reader.cancel(); }, { once: true });
    },
    async pull(controller) {
      const { done, value } = await reader.read();
      if (signal.aborted) return;
      if (done) controller.close();
      else controller.enqueue(value);
    },
  });
  return new Response(body, { headers: response.headers });
}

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
    const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
    const closes = method === 'POST' && /^\/api\/positions\/.*close$/.test(url.pathname);
    await pause(closes ? CLOSE_MS : waitFor(method), init?.signal ?? request?.signal);
    const raw = init?.body ?? (request ? await request.text() : null);
    const body = typeof raw === 'string' && raw ? JSON.parse(raw) : {};
    const response = answer(sampleBook(), method, url, body);
    setTimeout(announceChanges);
    return stoppable(response, init?.signal ?? request?.signal);
  };
  // Resting orders, stops and targets are checked even while no screen asks.
  announced = sampleBook().version;
  setInterval(() => {
    sampleBook().tick();
    announceChanges();
  }, 2_000);
}
