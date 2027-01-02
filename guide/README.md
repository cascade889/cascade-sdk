# Documentation site

Builds the pages in [`../docs`](../docs) into a [Starlight](https://starlight.astro.build) site. Edit `docs/`, not this folder;
`docs/SUMMARY.md` sets the sidebar.

```sh
npm ci
npm run dev     # local preview; run it again after changing docs/
npm run build   # fails on a missing page or a link to a missing file
```

`.github/workflows/docs.yml` publishes the site to GitHub Pages on every push to `main`.
