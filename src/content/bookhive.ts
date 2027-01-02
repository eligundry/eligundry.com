import { defineCollection } from 'astro:content'
import { z } from 'astro/zod'
import { averageColorFromURL } from '../lib/images'
import { withOrder } from '../lib/collections'
import {
  fetchBookhiveRecords,
  resolveActor,
  shelf,
  toBook,
  type BookhiveActor,
  type BookhiveRecord,
} from '../lib/bookhive'

interface BookhiveCollectionOptions {
  /** The reader's ATProto handle */
  handle: string
  shelf: 'reading' | 'finished'
  limit: number
}

// Both shelves come from the same records, so fetch them once a build
const cache = new Map<
  string,
  Promise<{ actor: BookhiveActor; records: BookhiveRecord[] }>
>()

function loadRecords(handle: string) {
  let pending = cache.get(handle)
  if (!pending) {
    pending = resolveActor(handle).then(async (actor) => ({
      actor,
      records: await fetchBookhiveRecords(actor),
    }))
    // Let a later loader retry after a failure, in dev
    pending.catch(() => cache.delete(handle))
    cache.set(handle, pending)
  }
  return pending
}

export const createBookhiveCollection = (params: BookhiveCollectionOptions) => {
  return defineCollection({
    // A failed fetch fails the build
    loader: async () => {
      const { actor, records } = await loadRecords(params.handle)

      const books = shelf(records, params.shelf)
        .map((record) => toBook(record, actor))
        .filter((book) => book !== null)
        // Extra books to stand in for any whose cover won't load
        .slice(0, params.limit * 2)

      const withColors = await Promise.all(
        books.map(async (book) => ({
          id: book.url,
          ...book,
          coverColor: await averageColorFromURL(book.cover).catch(() => null),
        }))
      )

      // A remote image that fails to load fails the build. averageColorFromURL
      // returns null when it couldn't fetch the cover, so drop those books.
      return withOrder(
        withColors
          .filter((book) => book.coverColor !== null)
          .slice(0, params.limit)
      )
    },
    schema: z.object({
      title: z.string(),
      author: z.string(),
      cover: z.string(),
      url: z.string(),
      /** 0 to 5 in half stars, or 0 when unrated */
      rating: z.number(),
      coverColor: z.string().nullable(),
      /** When a finished book was finished, as YYYY-MM-DD */
      ratedAt: z.string().nullable(),
      order: z.number(),
    }),
  })
}
