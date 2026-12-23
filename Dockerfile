# 신혼여행 앱을 Railway에서 실행하기 위한 설명서
# 1단계: 화면 파일 만들기
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# 2단계: 실행에 필요한 것만 담기
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY server ./server
# 서버도 함께 쓰는 계산 파일들 (예: src/lib/overnight.ts 야간비행 판단)
COPY src/lib ./src/lib
# 데이터(SQLite 파일·사진)는 Railway 볼륨 /data 에 저장됩니다 (DATA_DIR=/data)
EXPOSE 8787
CMD ["node", "--experimental-strip-types", "--no-warnings", "server/index.ts"]
