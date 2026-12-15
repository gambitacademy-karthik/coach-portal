# Gambit Chess Academy — Coach Portal

Standalone Coach Portal website, separate from the Student Portal.

**Live site:** https://gambitacademy-karthik.github.io/coach-portal/

## Local development

```bash
npm install
npm run dev
```

## Build and verification

```bash
npm run lint
npm run build
```

The React shell hosts the Coach Portal pages from `pages/` and keeps their existing Supabase realtime, board editor, and PGN/roadmap workflows. The deploy workflow builds the React entry, copies the direct pages into `dist/`, and publishes the site to GitHub Pages.
