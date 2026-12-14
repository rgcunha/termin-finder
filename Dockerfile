FROM node:26-alpine
ENV NODE_ENV=production
ENV PORT=80

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY ./dist .
EXPOSE 80
CMD ["node", "--enable-source-maps", "index.js"]
