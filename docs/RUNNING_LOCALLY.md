# Running locally (Windows PowerShell)

Requirements: Node.js 20.9 or newer (tested on 24.18), npm, Git.

```powershell
cd D:\MY_C_DRIVE_DATA\Documents\prompt-hack\lost-found-ai-detective
npm install
```

1. Fill `.env.local` (see [ENVIRONMENT.md](ENVIRONMENT.md)) and run the migrations (see [SUPABASE_SETUP.md](SUPABASE_SETUP.md)).
2. Start the dev server and open http://localhost:3000

```powershell
npm run dev
```

3. Optional demo data: put photos in `D:\MY_C_DRIVE_DATA\Documents\prompt-hack\test-images\` with filenames containing `bag` (two photos of the same bag are best), `wallet` and `bottle`, then, with the dev server running, in a second terminal:

```powershell
npm run seed:demo
```

The lost bag's claim code is printed once and saved to `.demo-claim.local` (git-ignored). Remove the demo records with `npm run seed:demo:clean` (it deletes only `is_demo = true` rows).

## Checks

```powershell
npm run lint
npx tsc --noEmit
npm run test:unit
npm run build
npm run test:e2e   # needs the dev server, all keys, migrations 001-004 and 2+ photos in test-images
```

## Production mode locally

```powershell
npm run build
npm start
```
