# Small Web Browser

```
docker compose up -d

cd server
npm install
npm run seed
npm run start:dev

cd client
npm install
npm run dev
```

Open http://localhost:3000. Add `?as=<person>` to pick who is browsing (`mara`, `tobias`, `imogen`, `dev`, `sol`, `wren`).

Run the seed again at any time to reset the data; it produces the same result every run:

```
cd server
npm run seed
```

Tests:

```
cd server && npm test
cd client && npm test
```

Checks:

```
cd server && npx tsc --noEmit
cd client && npx tsc --noEmit && npm run lint
```
