# Dripdle

A daily pipe puzzle. Turn the pipes so the water gets from the tank to the drain with no leaks. Every player gets the same board each day, and after you solve it you see how many moves everyone else needed.

There are also practice levels that the browser makes from a fixed seed, so you can play them without the daily schedule.

## How it runs

The site is a Cloudflare Pages project. Today's board and the past boards are built into the page, and future boards stay in a private repo. Each night at 01:00 UTC a worker in that repo starts a GitHub Action, which runs `npm run generate`, builds, and deploys.

`functions/api/stats.ts` takes one result per player for today's board and keeps it in Workers Analytics Engine. The win screen reads the counts back and draws the moves graph.

## Local work

```
npm install
npm run dev:setup   # test boards for today and three past days
npm run dev
```

`npm run dev` has no Pages Functions, so the graph shows made-up numbers there. To run the real functions, use `npm run preview`.

Before you call a change done, run `npm run tsc`, `npm run lint`, `npm test` and `npm run build`.

## Pages setup

The project needs these settings in the Cloudflare dashboard:

- an Analytics Engine binding `ANALYTICS` to the dataset `dripdle` (from `wrangler.toml`)
- the secret `CF_API_TOKEN`, a token with Account Analytics read
- the variable `CF_ACCOUNT_ID`
