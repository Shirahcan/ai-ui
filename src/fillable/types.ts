/** The same shapes ai-client's `Laravel\Fillable` stores and returns; positions are points from the page's top left. */
export type BlankType = 'text' | 'long_text' | 'date' | 'number' | 'checkbox' | 'choice' | 'initials' | 'signature' | 'file' | 'photo';

export type Rect = [left: number, top: number, right: number, bottom: number];

export type FillablePage = { width: number; height: number };

export type FillableRole = { key: string; name: string };

export type Blank = {
  id: string;
  page: number;
  rect: Rect;
  type: BlankType;
  label: string;
  /** Null or missing: the sender fills it in before sending. */
  role?: string | null;
  required?: boolean;
  /** Tick boxes that answer one question share a group. */
  group?: string | null;
  group_takes?: 'one' | 'many' | null;
  /** The question a group answers. */
  group_label?: string | null;
  options?: string[] | null;
  /** The product's own key for something it already knows. */
  fact?: string | null;
  source?: string | null;
  /** Asked only once `blank` has the answer `is`. */
  show_when?: { blank: string; is: string | boolean } | null;
  /** The blank this one repeats: asked once there, shown and printed here too. */
  same_as?: string | null;
  /** A photo's place: all of the picture, or as much as fills the box. Missing is `whole`. */
  fit?: 'whole' | 'fill' | null;
  /** `check`: only the AI saw it, so a person must confirm where it is. Never stored. */
  place?: 'measured' | 'check';
};

export type FillableLayout = { pages: FillablePage[]; roles: FillableRole[]; blanks: Blank[] };

/** One change the AI suggests after a second look (ai-client `reviseFillable`). Nothing happens until a person says yes. */
export type Proposal = { why: string } & (
  | { do: 'add'; blank: Blank }
  | { do: 'change'; id: string; with: Partial<Omit<Blank, 'id' | 'page' | 'rect'>> }
  | { do: 'remove'; id: string }
);

/** A signature or initials: drawn (base64 PNG, no data-URL prefix) or a typed name. */
export type Mark = { image: string } | { typed: string };

export type Answer = string | boolean | Mark | { ref: string; name: string } | PhotoAnswer | null;

/** Left, top, right and bottom of what is shown, as shares of the photo's sides. */
export type Crop = [left: number, top: number, right: number, bottom: number];

/** A `photo` blank's answer: a picture in the product's own storage, and the part of it to print. */
export type PhotoAnswer = { ref: string; name: string; sha256: string; crop?: Crop };

/** A picture ready to place, in the product's own storage. */
export type PictureFile = { ref: string; sha256: string; name: string; width: number; height: number };

/** Only on its page, on the first, on every page, or on all but the first. */
export type PictureOn = 'this' | 'first' | 'every' | 'rest';

export type PlacedPicture = Omit<PictureFile, 'width' | 'height'> & {
  id: string; page: number; rect: Rect; on: PictureOn;
  /** Under the words, for a pale one across the page. */
  behind?: boolean;
  /** 0.05 to 1. */
  opacity?: number;
  width?: number; height?: number;
};

/** One the file came with (ai-client `findPictures()`). `width` and `height` are its real dots. */
export type FoundPicture = { id: string; page: number; pages: number[]; rect: Rect; how: 'image' | 'drawing' | 'scan'; width: number; height: number };

export type RemovedPicture = Pick<FoundPicture, 'pages' | 'rect' | 'how'>;

export type Answers = Record<string, Answer | undefined>;
