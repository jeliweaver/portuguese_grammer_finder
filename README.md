# Portuguese Grammar Finder (website version)

A static website: plain HTML, CSS and JavaScript, with no server code and no build step.

## Files

- `index.html`: the page
- `css/styles.css`: all styles, including the Brazil (icon tiles) and Continental (azulejo) themes
- `js/kb.js`: the index of topics, page numbers and Embark steps
- `js/engine.js`: the search that matches a question to topics
- `js/app.js`: the page logic (results, themes, the PDF page viewer, saving pages)

Keep the folders as they are: `index.html` loads `css/` and `js/` by relative path.

## Put it online (any static host works)

**GitHub Pages**
1. Create a new GitHub repository and upload these files, keeping the folders.
2. In the repository, open Settings, then Pages.
3. Under "Build and deployment", choose "Deploy from a branch", pick `main` and `/ (root)`, and save.
4. After a minute the site is live at `https://<your-username>.github.io/<repository-name>/`.

**Netlify Drop**
1. Go to app.netlify.com/drop.
2. Drag this whole folder onto the page. You get a live link right away.

Cloudflare Pages, Vercel, or any regular web host work too: upload the folder as it is.

## Try it on your own computer first

Open a terminal in this folder and run `python3 -m http.server 8000`, then visit http://localhost:8000.
Double-clicking `index.html` mostly works too, but a local server is more reliable for the PDF viewer.

## Things to know

- **The books are not part of the website.** Each visitor adds their own PDF copies once, using "Your PDF books" at the top. The PDFs stay in that visitor's browser (IndexedDB) and are never uploaded anywhere. The page viewer and "Save these pages (PDF)" work from those local copies.
- **Internet libraries:** the PDF viewer loads pdf.js and pdf-lib from cdnjs.cloudflare.com when someone first opens pages, so visitors need an internet connection.
- **Links:** the book links go to the MTC Language Resources site and Embark, which still ask for a Church account sign-in. Opening pages from a visitor's own PDFs does not.
- **Settings remembered per browser:** the Studying choice (theme) and the native language are kept in localStorage.
- **Updating the index:** page numbers and topics live in `js/kb.js`. Change them there and upload the file again.
