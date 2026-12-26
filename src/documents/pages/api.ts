import type { PagesAsked } from './arrange';

export interface MadePdf {
  name: string;
  pages: number;
  bytes: number;
  /** False: as small as it stays readable, and still over the size asked for. */
  fits: boolean;
  /** Which run and which of its files, for a product that puts the result somewhere itself. */
  run: string;
  output: number;
  /** Sorted out of a scan and matched to a paper the product waits for: that paper, in the product's words (1.208). */
  match?: string;
}

export interface PageToolsApi {
  /**
   * `brought` is the same list as `files`, each as it was brought: a tidied photo is a new file, so a product that must
   * know which of its own documents are inside a PDF looks there (1.213).
   */
  make(files: File[], outputs: PagesAsked[], maxBytes: number | null, brought?: File[]): Promise<MadePdf[]>;
  open(made: MadePdf): Promise<Blob>;
  /** A photo as a clean page. Left out, photos are used as they are. */
  tidy?(photo: File): Promise<{ pdf: Blob; cropped: boolean }>;
}

/** The product's own signed-in calls. `post` and `get` give the answer's `data`; each throws with words for the person. */
export interface PageToolsHttp {
  post(path: string, form: FormData): Promise<unknown>;
  get(path: string): Promise<unknown>;
  blob(path: string): Promise<Blob>;
}

interface Run {
  id: string;
  status: 'queued' | 'working' | 'ready' | 'failed';
  metadata?: { outputs?: Omit<MadePdf, 'run' | 'output'>[]; cropped?: boolean };
  error?: string | null;
}

const LONGEST_MS = 5 * 60_000;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** The calls ai-client's `PageToolRoutes::mount()` answers. The work is queued there, so this asks until it is done. */
export function pageToolsApi(http: PageToolsHttp, path = 'ai/page-tools'): PageToolsApi {
  const done = async (tool: 'pages' | 'photo', form: FormData): Promise<Run> => {
    let run = (await http.post(`${path}/${tool}`, form)) as Run;
    const until = Date.now() + LONGEST_MS;
    for (let pause = 700; run.status === 'queued' || run.status === 'working'; pause = Math.min(pause + 300, 3000)) {
      if (Date.now() > until) throw new Error('This is taking much longer than it should. Your files are unchanged; try again.');
      await wait(pause);
      run = (await http.get(`${path}/${tool}/${run.id}`)) as Run;
    }
    if (run.status !== 'ready') throw new Error(run.error || 'This could not be done. Your files are unchanged; try again.');
    return run;
  };
  return {
    async make(files, outputs, maxBytes) {
      const form = new FormData();
      files.forEach((f) => form.append('files[]', f, f.name));
      form.append('outputs', JSON.stringify(outputs));
      if (maxBytes !== null) form.append('max_bytes', String(maxBytes));
      const run = await done('pages', form);
      return (run.metadata?.outputs ?? []).map((o, output) => ({ ...o, run: run.id, output }));
    },
    open: (made) => http.blob(`${path}/pages/${made.run}/file?output=${made.output}`),
    async tidy(photo) {
      const form = new FormData();
      form.append('file', photo, photo.name);
      const run = await done('photo', form);
      return { pdf: await http.blob(`${path}/photo/${run.id}/file`), cropped: run.metadata?.cropped === true };
    },
  };
}
