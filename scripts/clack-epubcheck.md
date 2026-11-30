# Validating Clack EPUB exports with EPUBCheck

EPUBCheck isn't bundled. It needs Java 11 or newer.

1. Download the latest EPUBCheck 5.x release zip from https://github.com/w3c/epubcheck/releases and unzip it.
2. Write sample books (with a cover, without a cover, and single-section) to a folder:
   `npx tsx scripts/clack-sample-epub.ts /tmp/clack-epubs`
   Or export your own manuscript with File → Export… → EPUB.
3. Validate each book:
   `java -jar epubcheck-5.x/epubcheck.jar /tmp/clack-epubs/with-cover.epub`
4. Expect `No errors or warnings detected.` Then open the books in Apple Books and Kindle Previewer. Check that the table-of-contents links land on the right chapters, and that resizing the text reflows without blank pages.
