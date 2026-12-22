# Bruno collection

Open this folder as a collection in [Bruno](https://www.usebruno.com/) and pick the `local` environment, or run from the CLI:

```bash
npm run dev                      # API on :3000 (MongoDB must be running: npm run db:up)
npx @usebruno/cli run --env local   # from this folder
```

## MongoDB connection

The local MongoDB 9 container from `docker-compose.yml` runs **without authentication**, so there is no username or password:

- URI: `mongodb://localhost:27017` (use `MONGO_PORT=27018 npm run db:up` and `mongodb://localhost:27018` if 27017 is busy)
- Database: `payments_demo` (collection `payments`)
- To browse data: `npm run db:ui` and open http://localhost:8081, or `npm run db:shell`.
- For MongoDB Compass or mongosh, connect with the URI above. Tests use throwaway `payments_demo_test_*` databases.

If you point `MONGODB_URI` at Atlas, keep the real user and password in your own `.env` (git-ignored), never in this folder.
