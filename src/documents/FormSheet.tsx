import { useEffect, useRef, useState } from 'react';
import type { FormPages, PdfPage } from './pdf';
import { useDocumentWords } from './words';

/**
 * Said by the form to a reader without its scripts ("JavaScript has been disabled, the form requires JavaScript..."): true
 * of this picture, and useless to whoever looks at it.
 */
const NOT_FOR_A_PICTURE = /javascript/i;

/**
 * One page of a form only Adobe Reader draws (1.227.0): its own boxes and the answers in them, to look at and never to
 * type in. No script of the form runs, so what Adobe adds while it is open (page numbers, the barcodes) is not here. That
 * is why the words across it are always there: a picture of a form must never be mistaken for the file to send.
 *
 * `onDrawn` (1.228.0) is given the drawn page once it is on the screen, for a product that marks its boxes. Its own
 * elements still take no click: lay buttons over it.
 */
export function FormSheet({ page, form, scale, onDrawn }: { page: PdfPage; form: FormPages; scale: number; onDrawn?: (sheet: HTMLElement) => void }) {
  const { words } = useDocumentWords();
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const size = page.getViewport({ scale: 1 });
  // Read through a ref: one written inline must not draw the page again.
  const told = useRef(onDrawn);
  useEffect(() => {
    told.current = onDrawn;
  });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // Drawn aside, so a page left before it is ready never shows half of it.
    const sheet = document.createElement('div');
    let gone = false;
    form.draw(page, sheet).then(() => {
      if (gone) return;
      lookOnly(sheet);
      el.replaceChildren(sheet);
      told.current?.(sheet);
    }, () => {
      if (!gone) setFailed(true);
    });
    return () => {
      gone = true;
      el.replaceChildren();
    };
  }, [page, form]);

  return (
    <>
      <style>{FORM_CSS}</style>
      <div ref={box} data-form-sheet style={{ position: 'absolute', left: 0, top: 0, width: size.width, height: size.height, transform: `scale(${scale})`, transformOrigin: '0 0' }} />
      {failed && <p role="alert" className="absolute inset-x-4 top-4 m-0 text-sm text-slate-600">{words.pageNotDrawn}</p>}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex flex-col items-center justify-around overflow-hidden">
        {[0, 1, 2].map((i) => (
          <span key={i} className="select-none whitespace-nowrap font-bold uppercase" style={{ transform: 'rotate(-28deg)', fontSize: size.width * scale * 0.062, color: 'rgba(100, 116, 139, 0.2)', letterSpacing: '0.04em' }}>{words.previewMark}</span>
        ))}
      </div>
    </>
  );
}

/** Nothing in it takes a click or a key, except its links; and what only makes sense in Adobe is taken away. */
function lookOnly(sheet: HTMLElement): void {
  for (const el of sheet.querySelectorAll<HTMLElement>('input, select, textarea, button')) {
    el.tabIndex = -1;
    el.setAttribute('aria-readonly', 'true');
    el.style.pointerEvents = 'none';
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.readOnly = true;
    el.removeAttribute('required');
    // Validate, Clear Form, Help: they do nothing here.
    if (el.tagName === 'BUTTON' || (el as HTMLInputElement).type === 'button') el.style.visibility = 'hidden';
  }
  for (const el of sheet.querySelectorAll<HTMLElement>('.xfaRich, .xfaDraw, span, p')) {
    if (el.children.length === 0 && NOT_FOR_A_PICTURE.test(el.textContent ?? '')) el.style.visibility = 'hidden';
  }
  // A form's crest comes without a word about it. An empty one says "nothing to read", where none at all reads the address out.
  for (const el of sheet.querySelectorAll<HTMLImageElement>('img:not([alt])')) el.alt = el.getAttribute('aria-label') ?? '';
  // A picture the form names and does not carry (the little arrow beside two dates of IMM 1344) was a broken icon.
  for (const el of sheet.querySelectorAll<HTMLImageElement>('img')) {
    const away = () => {
      el.style.visibility = 'hidden';
    };
    if (el.getAttribute('src')) el.addEventListener('error', away, { once: true });
    else away();
  }
}

/**
 * PDF.js's own rules for these pages (web/pdf_viewer.css, Apache 2.0, version 6.5), only those a picture needs. Left out:
 * the red frame round a required box, the highlight of a search, and what a focused box looks like. ⚠ The product's own
 * reset is undone first (`revert`), or its borders and heights would land in the form.
 */
const FORM_CSS = `
[data-form-sheet] .xfaLayer{color-scheme:only light;background-color:transparent;position:absolute;text-align:initial;top:0;left:0;transform-origin:0 0;line-height:1.2}
[data-form-sheet] .xfaLayer *{color:inherit;font:inherit;font-kerning:inherit;letter-spacing:-0.01px;text-align:inherit;text-decoration:inherit;box-sizing:border-box;background-color:transparent;padding:0;margin:0;pointer-events:none;line-height:inherit;border-radius:0;box-shadow:none;--tw-ring-shadow:none}
[data-form-sheet] .xfaLayer img,[data-form-sheet] .xfaLayer svg{display:inline;max-width:none;vertical-align:baseline}
[data-form-sheet] .xfaLayer a{color:blue;pointer-events:auto}
[data-form-sheet] .xfaPage{overflow:hidden;position:relative}
[data-form-sheet] .xfaContentarea{position:absolute}
[data-form-sheet] .xfaPrintOnly{display:none}
[data-form-sheet] .xfaRich li{margin-left:3em}
[data-form-sheet] .xfaFont{color:black;font-weight:normal;font-kerning:none;font-size:10px;font-style:normal;letter-spacing:0;text-decoration:none;vertical-align:0}
[data-form-sheet] .xfaCaption{overflow:hidden;flex:0 0 auto}
[data-form-sheet] .xfaCaptionForCheckButton{overflow:hidden;flex:1 1 auto}
[data-form-sheet] .xfaLabel,[data-form-sheet] .xfaWrapped{width:100%;height:100%}
[data-form-sheet] .xfaLeft{display:flex;flex-direction:row;align-items:center}
[data-form-sheet] .xfaRight{display:flex;flex-direction:row-reverse;align-items:center}
[data-form-sheet] :is(.xfaLeft,.xfaRight)>:is(.xfaCaption,.xfaCaptionForCheckButton){max-height:100%}
[data-form-sheet] .xfaTop{display:flex;flex-direction:column;align-items:flex-start}
[data-form-sheet] .xfaBottom{display:flex;flex-direction:column-reverse;align-items:flex-start}
[data-form-sheet] :is(.xfaTop,.xfaBottom)>:is(.xfaCaption,.xfaCaptionForCheckButton){width:100%}
[data-form-sheet] .xfaBorder{background-color:transparent;position:absolute}
[data-form-sheet] .xfaTextfield,[data-form-sheet] .xfaSelect{height:100%;width:100%;flex:1 1 auto;border:none;resize:none;min-height:0;background-image:linear-gradient(rgba(0,54,255,.08),rgba(0,54,255,.08))}
[data-form-sheet] .xfaSelect{padding-inline:2px;-webkit-appearance:none;appearance:none}
[data-form-sheet] :is(.xfaTop,.xfaBottom)>:is(.xfaTextfield,.xfaSelect){flex:0 1 auto}
[data-form-sheet] .xfaButton{width:100%;height:100%;border:none;text-align:center}
[data-form-sheet] .xfaLink{width:100%;height:100%;position:absolute;top:0;left:0}
[data-form-sheet] :is(.xfaCheckbox,.xfaRadio){width:100%;height:100%;flex:0 0 auto;border:none;-webkit-appearance:auto;appearance:auto}
[data-form-sheet] .xfaRich{white-space:pre-wrap;width:100%;height:100%}
[data-form-sheet] .xfaImage{object-position:left top;object-fit:contain;width:100%;height:100%}
[data-form-sheet] :is(.xfaLrTb,.xfaRlTb,.xfaTb){display:flex;flex-direction:column;align-items:stretch}
[data-form-sheet] .xfaLr{display:flex;flex-direction:row;align-items:stretch}
[data-form-sheet] .xfaRl{display:flex;flex-direction:row-reverse;align-items:stretch}
[data-form-sheet] .xfaTb>div{justify-content:left}
[data-form-sheet] :is(.xfaPosition,.xfaArea){position:relative}
[data-form-sheet] .xfaValignMiddle{display:flex;align-items:center}
[data-form-sheet] .xfaTable{display:flex;flex-direction:column;align-items:stretch}
[data-form-sheet] .xfaTable .xfaRow{display:flex;flex-direction:row;align-items:stretch}
[data-form-sheet] .xfaTable .xfaRlRow{display:flex;flex-direction:row-reverse;align-items:stretch;flex:1}
[data-form-sheet] .xfaTable .xfaRlRow>div{flex:1}
[data-form-sheet] :is(.xfaNonInteractive,.xfaDisabled,.xfaReadOnly) :is(input,textarea){background:initial}
`;
