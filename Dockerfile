FROM oven/bun:1-alpine
ENV NODE_ENV=production
ENV PORT=80

WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --production --frozen-lockfile --ignore-scripts
COPY ./src ./src
EXPOSE 80
CMD ["bun", "src/index.ts"]
