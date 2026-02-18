FROM node:24-alpine

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@10.29.3 --activate

COPY package.json pnpm-lock.yaml ./

RUN pnpm install --frozen-lockfile

COPY . .

CMD ["node", "--disable-warning=ExperimentalWarning", "--experimental-transform-types", "src/index.ts"]
