export type DesignRow = { revision: number; design: string };
export type MediaInfo = { mime: string; bytes: number };
type MaybePromise<T> = T | Promise<T>;
export interface EditionStore {
  latest(): MaybePromise<DesignRow | null | undefined>;
  version(n: number): MaybePromise<DesignRow | null | undefined>;
  history(): MaybePromise<{ revision: number; at: string }[]>;
  append(base: number, design: string, author: string): MaybePromise<number>;
  mediaInfo(id: string): MaybePromise<MediaInfo | null | undefined>;
  readMedia(
    id: string,
    range: { start: number; end: number } | null,
  ): MaybePromise<BodyInit | null>;
  saveMedia(id: string, mime: string, bytes: Uint8Array): MaybePromise<void>;
}
export function service(
  request: Request,
  path: string,
  store: EditionStore,
  identify: () => Promise<{
    owner: boolean;
    id: string;
    profile?: { id: string; name: string } | null;
  }>,
): Promise<Response>;
