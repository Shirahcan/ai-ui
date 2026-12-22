/**
 * `@shirahcan/ai-ui/player`: the estate's one video player, for demos, how-tos and anything else a product shows.
 *
 * ⚠ ITS OWN ENTRY, NOT PART OF `/qa`, though QA demos are what it first plays: a how-to is watched on a client's page,
 * and `/qa` would bring the walk runner and the recorder along with it.
 */
export { VideoPlayer } from './VideoPlayer';
export type { VideoPlayerProps } from './VideoPlayer';
export type { PlayerScene, PlayerSceneClock } from './useProgramme';
/** For the scene a product draws (here or in a live demo): keeps its CSS animations to the clock it is given. */
export { useSceneTimeline } from '../scene/useSceneTimeline';
export type { VideoResolution } from './SettingsPanel';
export type { CaptionSize, PlayerPreferences } from './preferences';
