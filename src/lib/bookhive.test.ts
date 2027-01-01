import { expect, test } from 'vitest'
import {
  bookStatus,
  newYorkDate,
  shelf,
  stars,
  toBook,
  type BookhiveRecord,
} from './bookhive'

const actor = { did: 'did:plc:abc', pds: 'https://pds.example' }

const record = (overrides: Partial<BookhiveRecord>): BookhiveRecord => ({
  title: 'Book',
  authors: 'Author',
  hiveId: 'bk_1',
  status: 'buzz.bookhive.defs#finished',
  createdAt: '2026-12-30T19:46:00.000Z',
  cover: { ref: { $link: 'bafkcover' } },
  ...overrides,
})

test('bookStatus drops the lexicon prefix', () => {
  expect(bookStatus(record({}))).toBe('finished')
  expect(bookStatus(record({ status: undefined }))).toBeUndefined()
})

test('finished books sort by finish date, with undated books last', () => {
  const books = shelf(
    [
      record({ hiveId: 'undated' }),
      record({ hiveId: 'old', finishedAt: '2025-01-01T12:00:00.000Z' }),
      record({ hiveId: 'reading', status: 'buzz.bookhive.defs#reading' }),
      record({ hiveId: 'new', finishedAt: '2026-12-31T21:17:29.276Z' }),
    ],
    'finished'
  )
  expect(books.map((book) => book.hiveId)).toEqual(['new', 'old', 'undated'])
})

test('books being read sort by their latest activity', () => {
  const reading = 'buzz.bookhive.defs#reading'
  const books = shelf(
    [
      record({
        hiveId: 'stale',
        status: reading,
        startedAt: '2025-03-28T12:00:00.000Z',
        createdAt: '2025-03-28T12:00:00.000Z',
      }),
      record({
        hiveId: 'progress',
        status: reading,
        startedAt: '2026-11-15T12:00:00.000Z',
        createdAt: '2026-11-15T12:00:00.000Z',
        bookProgress: { updatedAt: '2027-01-01T15:48:10.017Z' },
      }),
      record({
        hiveId: 'started',
        status: reading,
        startedAt: '2026-12-20T12:00:00.000Z',
        createdAt: '2026-12-20T12:00:00.000Z',
      }),
    ],
    'reading'
  )
  expect(books.map((book) => book.hiveId)).toEqual([
    'progress',
    'started',
    'stale',
  ])
})

test('toBook', () => {
  expect(
    toBook(record({ stars: 9, finishedAt: '2027-01-01T03:00:00.000Z' }), actor)
  ).toEqual({
    title: 'Book',
    author: 'Author',
    cover:
      'https://pds.example/xrpc/com.atproto.sync.getBlob?did=did%3Aplc%3Aabc&cid=bafkcover',
    url: 'https://bookhive.buzz/books/bk_1',
    rating: 4.5,
    // 3 AM UTC is still New Year's Eve in New York
    ratedAt: '2026-12-31',
  })
  expect(toBook(record({ cover: undefined }), actor)).toBeNull()
  expect(toBook(record({}), actor)?.rating).toBe(0)
})

test('newYorkDate', () => {
  expect(newYorkDate('2026-08-16T12:00:00.000Z')).toBe('2026-08-16')
})

test('stars', () => {
  expect(stars(5)).toBe('★★★★★')
  expect(stars(3.5)).toBe('★★★½☆')
  expect(stars(1)).toBe('★☆☆☆☆')
})
