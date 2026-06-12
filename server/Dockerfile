FROM node:20-alpine

WORKDIR /app

COPY package.json ./
# No npm install needed — zero external dependencies

COPY index.mjs ./

EXPOSE 3001

ENV PORT=3001

CMD ["node", "index.mjs"]
