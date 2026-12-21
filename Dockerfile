# Karachi Events — production image (Hostinger VPS, any Docker host)
FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# Database type the image is built for: postgresql (docker-compose default) or mysql
ARG DB_PROVIDER=postgresql
ENV DB_PROVIDER=$DB_PROVIDER

COPY package.json package-lock.json ./
COPY scripts ./scripts
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build

ENV NODE_ENV=production \
    PORT=3000 \
    INTERNAL_SCHEDULER=true
EXPOSE 3000
# creates/updates tables, seeds an empty calendar, then starts the server
CMD ["npm", "start"]
