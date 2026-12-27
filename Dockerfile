FROM node:24-slim

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY client/package*.json ./client/
RUN npm --prefix client ci

COPY . .
RUN npm --prefix client run build

ENV NODE_ENV=production
ENV PORT=4100
ENV HOST=0.0.0.0

EXPOSE 4100

CMD ["node", "server/index.js"]
