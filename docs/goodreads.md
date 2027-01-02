# Goodreads reviews

The homepage's books come from Bookhive now (`src/content/bookhive.ts`), which
keeps them as `buzz.bookhive.book` records in Eli's own ATProto repo. The
`goodreads_reviews` table is an archive of the Goodreads years, keyed by
Goodreads' book ID, and builds no longer write to it.

## Where the data came from

- **Each build, until the move to Bookhive**: a loader that read Goodreads'
  public shelf widget (Goodreads retired its RSS feeds in October 2026) upserted the books from the
  `currently-reading` and `read` widgets: title, author, cover, shelf, rating,
  review ID, and the rating date when the updates widget has it. A failed write
  fails the build.
- **A Goodreads export**: `pnpm goodreads:import <export.csv>` backfills every
  shelf from My Books > Import and export > Export library. It's the only source
  of the review text (HTML, as Goodreads exports it), spoiler flag, read and
  added dates, ISBN13, page count, and publication year. It keeps the cover,
  review ID, and rating date that only the widgets know, and is safe to re-run.
  "Private Notes" are never saved. Don't commit the export.

The export wins. It's more complete and accurate than the widgets, so once an
import has written a book (`importedAt` is set), builds only fill in the cover,
review ID, and rating date, and never change its title, author, shelf, or
rating. Re-import a fresh export to pick up later changes to those books. Books
the export doesn't cover keep following the widgets.

Both writes are `INSERT … ON CONFLICT DO UPDATE` sent with `db.batch`, so they
work on D1, which has no interactive transactions.

The merge logic is tested against an in-memory SQLite database built from the
migration in `src/lib/goodreads.db.test.ts`.
