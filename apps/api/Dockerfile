FROM node:20-alpine AS base
WORKDIR /app
COPY package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
RUN npm install --workspace=@promptlab/shared --workspace=@promptlab/api

COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build -w @promptlab/shared && npm run build -w @promptlab/api

EXPOSE 4000
CMD ["node", "apps/api/dist/index.js"]
