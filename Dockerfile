FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js prices.json ./
COPY src ./src
COPY public ./public
# Uploads, memory and the spending ledger live here; mount a volume to keep
# them across restarts.
RUN mkdir -p /app/data && chown node:node /app/data
VOLUME /app/data
# Reachable from outside the container, so ACCESS_PASSWORD must be set
# when the container is started; the server refuses to start without it.
ENV HOST=0.0.0.0 PORT=3000
EXPOSE 3000
USER node
CMD ["node", "server.js"]
