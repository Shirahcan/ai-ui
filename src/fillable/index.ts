/**
 * `@shirahcan/ai-ui/fillable`: any document made fillable and signable, for every product. HEADLESS: behaviour, rules
 * and accessibility, no looks and no words of its own beyond what is missing. Pairs with ai-client's
 * `Laravel\Fillable` (1.108). Its own entry, so a signer's page loads none of the assistant.
 */
export { useLayoutEditor } from './useLayoutEditor';
export type { LayoutEditor } from './useLayoutEditor';
export { useFiller } from './useFiller';
export type { Filler, FillerApi, Saving } from './useFiller';
export { useSignaturePad } from './useSignaturePad';
export { placed, SIZES } from './geometry';
export type { Corner } from './geometry';
export { fault, firstOf, isAsked, missing, readingOrder, rivals } from './rules';
export type { Answer, Answers, Blank, BlankType, FillableLayout, FillablePage, FillableRole, Mark, Proposal, Rect } from './types';
