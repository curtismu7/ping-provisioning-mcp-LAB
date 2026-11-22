FROM node:26-alpine
WORKDIR /app
COPY package.json ./
COPY server ./server
ENV PPMCP_BIND=0.0.0.0
EXPOSE 7910
CMD ["node", "server/index.mjs"]
