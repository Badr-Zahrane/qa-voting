FROM node:20-slim
WORKDIR /app

# Install dependencies first so Docker can cache this layer
COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

ENV PORT=3001
ENV DB_PATH=/data/qa.sqlite
RUN mkdir -p /data && chown node:node /data
EXPOSE 3001
USER node
CMD ["node", "server.js"]
