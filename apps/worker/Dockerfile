FROM node:20-alpine AS base
WORKDIR /app
COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/worker/package.json apps/worker/
RUN npm install --workspace=@promptlab/shared --workspace=@promptlab/worker

COPY packages/shared packages/shared
COPY apps/worker apps/worker
RUN npm run build -w @promptlab/shared && npm run build -w @promptlab/worker

CMD ["node", "apps/worker/dist/index.js"]
