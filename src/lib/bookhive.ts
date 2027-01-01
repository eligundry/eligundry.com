/**
 * Books from Bookhive (https://bookhive.buzz), which keeps each book on a
 * shelf as a `buzz.bookhive.book` record in the reader's own ATProto repo, so
 * they can be read straight from the PDS with no API key.
 */

const COLLECTION = 'buzz.bookhive.book'

export type BookhiveStatus =
  | 'finished'
  | 'reading'
  | 'wantToRead'
  | 'abandoned'
  | 'owned'

/** The fields of a `buzz.bookhive.book` record that the site uses. */
export interface BookhiveRecord {
  title: string
  authors: string
  hiveId: string
  status?: string
  /** 1 to 10, so half stars are possible */
  stars?: number
  review?: string
  cover?: { ref: { $link: string }; mimeType?: string }
  createdAt: string
  startedAt?: string
  finishedAt?: string
  bookProgress?: { updatedAt?: string }
}

export interface BookhiveBook {
  title: string
  author: string
  cover: string
  url: string
  /** 0 to 5 in half stars, or 0 when unrated */
  rating: number
  /** When it was finished, as YYYY-MM-DD in New York time */
  ratedAt: string | null
}

export interface BookhiveActor {
  did: string
  pds: string
}

/** The DID and PDS of a handle like eligundry.dev. */
export async function resolveActor(handle: string): Promise<BookhiveActor> {
  const resolveURL = new URL(
    'https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle'
  )
  resolveURL.searchParams.set('handle', handle)
  const resolved = await fetch(resolveURL)
  if (!resolved.ok) {
    throw new Error(`Failed to resolve ${handle}: ${resolved.statusText}`)
  }
  const { did } = (await resolved.json()) as { did: string }

  const docURL = did.startsWith('did:web:')
    ? `https://${did.slice('did:web:'.length)}/.well-known/did.json`
    : `https://plc.directory/${did}`
  const docResponse = await fetch(docURL)
  if (!docResponse.ok) {
    throw new Error(`Failed to fetch the DID document for ${did}`)
  }
  const doc = (await docResponse.json()) as {
    service?: { id: string; serviceEndpoint: string }[]
  }
  const pds = doc.service?.find(
    (service) => service.id === '#atproto_pds'
  )?.serviceEndpoint
  if (!pds) throw new Error(`${did} has no PDS`)

  return { did, pds }
}

/** Every Bookhive record in the actor's repo. */
export async function fetchBookhiveRecords({
  did,
  pds,
}: BookhiveActor): Promise<BookhiveRecord[]> {
  const records: BookhiveRecord[] = []
  let cursor: string | undefined

  do {
    const url = new URL('/xrpc/com.atproto.repo.listRecords', pds)
    url.searchParams.set('repo', did)
    url.searchParams.set('collection', COLLECTION)
    url.searchParams.set('limit', '100')
    if (cursor) url.searchParams.set('cursor', cursor)

    const response = await fetch(url)
    if (!response.ok) {
      throw new Error(`Failed to list Bookhive books: ${response.statusText}`)
    }
    const page = (await response.json()) as {
      records: { value: BookhiveRecord }[]
      cursor?: string
    }
    records.push(...page.records.map((record) => record.value))
    cursor = page.records.length ? page.cursor : undefined
  } while (cursor)

  return records
}

/** `buzz.bookhive.defs#finished` as `finished`. */
export function bookStatus(record: BookhiveRecord): string | undefined {
  return record.status?.split('#').pop()
}

/** An ISO timestamp as YYYY-MM-DD in New York, where Eli reads. */
export function newYorkDate(timestamp: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(timestamp))
}

/**
 * The last time a book being read was touched: its progress, else when it was
 * started. createdAt is a last resort, since an import sets it to the day of
 * the import.
 */
function lastReadingActivity(record: BookhiveRecord): string {
  return record.bookProgress?.updatedAt ?? record.startedAt ?? record.createdAt
}

/**
 * The books on a shelf, newest first: books being read by their latest
 * activity, finished books by when they were finished. Finished books with no
 * finish date come last, since an import gives them all the same createdAt.
 */
export function shelf(
  records: BookhiveRecord[],
  status: 'reading' | 'finished'
): BookhiveRecord[] {
  const books = records.filter((record) => bookStatus(record) === status)

  if (status === 'reading') {
    return books.sort((a, b) =>
      lastReadingActivity(b).localeCompare(lastReadingActivity(a))
    )
  }

  return books.sort((a, b) =>
    (b.finishedAt ?? '').localeCompare(a.finishedAt ?? '')
  )
}

/**
 * The PDS URL of a blob. getBlob answers with a redirect to a link that
 * expires in a minute, so follow it only when downloading.
 */
export function blobURL({ did, pds }: BookhiveActor, cid: string): string {
  const url = new URL('/xrpc/com.atproto.sync.getBlob', pds)
  url.searchParams.set('did', did)
  url.searchParams.set('cid', cid)
  return url.toString()
}

/** A record as the homepage shows it. Books without a cover are left out. */
export function toBook(
  record: BookhiveRecord,
  actor: BookhiveActor
): BookhiveBook | null {
  const cid = record.cover?.ref.$link
  if (!cid) return null

  return {
    title: record.title,
    author: record.authors,
    // The original blob from Eli's PDS. Astro downloads it at build time and
    // serves an optimized copy from the site, so no one's CDN is hotlinked.
    cover: blobURL(actor, cid),
    url: `https://bookhive.buzz/books/${record.hiveId}`,
    rating: (record.stars ?? 0) / 2,
    ratedAt:
      bookStatus(record) === 'finished' && record.finishedAt
        ? newYorkDate(record.finishedAt)
        : null,
  }
}

/** A 0 to 5 rating in half stars as text, like ★★★½☆. */
export function stars(rating: number): string {
  const full = Math.floor(rating)
  const half = rating - full >= 0.5
  return (
    '★'.repeat(full) + (half ? '½' : '') + '☆'.repeat(5 - full - (half ? 1 : 0))
  )
}
