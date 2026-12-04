# Vratsanos Family History

Research into Maria Vratsanos's family, starting with her grandfather Spyros Menas Vratsanos
(Σπύρος Μηνάς Βρατσάνος, Athens 1920 to 2013) and working back through the Vratsanos, Toufexis,
Papagiannopoulos (Poole) and Paneris lines in Athens, Kea, Skopelos and Samos.

Every fact is tied to a record. The scans are in `records/`, each with a transcription and, for
Greek records, an English translation.

## See the website on your own computer

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Windows, Mac or
Linux), git, and access to this repository on GitHub: it is private, so ask its owner to add
your GitHub account. Then let git sign in to GitHub, once, with the
[GitHub CLI](https://cli.github.com/). Run both lines even if you are already signed in to `gh`;
without the second, the clone stops with "could not read Username for 'https://github.com'":

```sh
gh auth login
gh auth setup-git
```

Then, in a terminal:

```sh
git clone --recurse-submodules https://github.com/thekeenant/vratsanos
cd vratsanos
docker compose up --build
```

Wait for the line `Serving /tmp/site at http://localhost:8080/`, then open
<http://localhost:8080/>. The first run takes several minutes, because it builds the tools;
later runs start in under a minute. Press Ctrl+C in the terminal to stop it, then `docker compose down` to tidy up.

To get the latest research later:

```sh
git pull --recurse-submodules
docker compose up --build
```

If you cloned without `--recurse-submodules` and the `tools/` folder is empty, run
`git submodule update --init`.

## What is in here

| Folder or file | What it holds |
|---|---|
| `data/tree.ged` | The family tree (GEDCOM 7). Every parent link is labelled proven, supported, traditional or open |
| `records/` | One folder per record: the image, `transcription.md` (its own words) and `translation.md` (English) |
| `research/people/` | A story for each main person, the open questions and the short summaries shown on the site |
| `research/searches.md` | Every source searched, including the ones that found nothing |
| `research/log.md` | A dated log of the research |
| `research/requests.md` | Records to order, offices to write to and places to visit |
| `research/greek-letters-for-maria.html` | Ready-to-send letters in Greek with English below (open it in a browser) |
| `docs/RESEARCH.md` | How this family is researched: Greek naming, where the records are, lessons learned |
| `site/` | The website's hand-written pages |
| `tools/` | [gedcheck](https://github.com/thekeenant/gedcheck), which checks the tree and builds the website |

## What the labels mean

- **proven**: an original record states the relationship.
- **supported**: several records agree, but none states it outright.
- **traditional**: family memory or a compiled tree only.
- **open**: not known yet.

## Privacy

The website shows nothing but a name for anyone who may be living. That includes Maria, Adam and
Maria's father. The build refuses to finish if a page would show more.

## Other commands

```sh
# Build the finished website into ./dist, to copy to any web host
docker compose run --rm build

# Check the tree after editing it
docker compose run --rm site validate
```

The tools' own Docker guide is at `tools/docs/DOCKER.md`, and the general research method at
`tools/docs/RESEARCH.md`.
