FROM node:24-alpine AS dependencies
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY --from=dependencies /app/node_modules ./node_modules
COPY package.json .sequelizerc app.js server.js ./
COPY config/ ./config/
COPY controllers/ ./controllers/
COPY middleware/ ./middleware/
COPY migrations/ ./migrations/
COPY models/ ./models/
COPY routes/ ./routes/
COPY scripts/ ./scripts/
COPY services/ ./services/
COPY sockets/ ./sockets/
COPY my-app/src/lib/weatherPalettes.json ./my-app/src/lib/weatherPalettes.json

EXPOSE 3000
CMD ["sh", "-c", "npm run db:migrate && exec node server.js"]
