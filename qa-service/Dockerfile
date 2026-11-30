FROM node:22-slim
WORKDIR /app

# better-sqlite3 is a native module: if no prebuilt binary is available,
# npm compiles it, which needs python3, make and g++
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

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
