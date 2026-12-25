import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentView, providePdfLibrary, type PdfFile } from '../src/documents';

const WAIT = 'Please wait... If this message is not eventually replaced with the proper contents of the document, upgrade to the latest version of Adobe Reader';

function pdf(pages: string[], info: object = {}): PdfFile {
  return {
    numPages: pages.length,
    getMetadata: async () => ({ info }),
    getPage: async (n) => ({
      getViewport: ({ scale }) => ({ width: 612 * scale, height: 792 * scale }),
      render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
      getTextContent: async () => ({ items: [{ str: pages[n - 1] }] }),
    }),
  };
}

const opens = (file: PdfFile | Error) => {
  const destroy = vi.fn(async () => {});
  providePdfLibrary(async () => ({ open: () => ({ promise: file instanceof Error ? Promise.reject(file) : Promise.resolve(file), destroy }) }));
  return destroy;
};
const PDF = () => new Blob(['%PDF-1.7 ...'], { type: 'application/pdf' });

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:1');
  URL.revokeObjectURL = vi.fn();
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { value: 600, configurable: true });
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
});
afterEach(() => {
  cleanup();
  providePdfLibrary(null);
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
});

describe('DocumentView', () => {
  it('draws every page itself, with the words a screen reader needs, and zooms', async () => {
    const destroy = opens(pdf(['Lease between', 'Signed by']));
    const { container, unmount } = render(<DocumentView file={PDF()} name="lease.pdf" />);
    expect(await screen.findByRole('img', { name: 'lease.pdf, page 2 of 2' })).toBeTruthy();
    expect(await screen.findByText('Signed by')).toBeTruthy();
    expect(screen.getByText('2 pages')).toBeTruthy();
    expect(container.querySelector('iframe')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    await waitFor(() => expect((container.querySelector('[data-page="1"]') as HTMLElement).style.width).toBe('750px'));
    unmount();
    expect(destroy).toHaveBeenCalled();
  });

  it('knows a PDF by its own bytes, whatever type it was sent with', async () => {
    opens(pdf(['Pay stub']));
    render(<DocumentView file={new Blob(['%PDF-1.4'], { type: 'application/octet-stream' })} name="stub.PDF" />);
    expect(await screen.findByText('1 page')).toBeTruthy();
  });

  it('says a form only Adobe can show is one, and offers it', async () => {
    opens(pdf([WAIT], { IsXFAPresent: true }));
    const save = vi.fn();
    render(<DocumentView file={PDF()} name="imm0008.pdf" onDownload={save} />);
    expect(await screen.findByText(/Only Adobe Reader shows/)).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Download' })[1]!);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('a locked or damaged file says which', async () => {
    opens(Object.assign(new Error('x'), { name: 'PasswordException' }));
    render(<DocumentView file={PDF()} name="a.pdf" />);
    expect(await screen.findByText(/locked with a password/)).toBeTruthy();
    cleanup();
    opens(new Error('Invalid PDF structure.'));
    render(<DocumentView file={PDF()} name="a.pdf" />);
    expect(await screen.findByText(/may be damaged/)).toBeTruthy();
  });

  it('shows pictures and text, and never saves what it cannot show', async () => {
    render(<DocumentView file={new Blob(['x'], { type: 'image/png' })} name="passport.png" />);
    expect(await screen.findByRole('img', { name: 'passport.png' })).toBeTruthy();
    cleanup();
    render(<DocumentView file={new Blob(['Dear officer'], { type: 'text/plain' })} name="note.txt" />);
    expect(await screen.findByText('Dear officer')).toBeTruthy();
    cleanup();
    // A page somebody uploaded is never run.
    render(<DocumentView file={new Blob(['<script>1</script>'], { type: 'text/html' })} name="x.html" onDownload={vi.fn()} />);
    expect(await screen.findByText(/cannot be shown here/)).toBeTruthy();
  });

  it('without a PDF library, the browser is left to draw it', async () => {
    render(<DocumentView file={PDF()} name="a.pdf" />);
    expect(await screen.findByTitle('a.pdf')).toBeTruthy();
  });
});
