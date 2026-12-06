FROM node:22-alpine AS storefront
WORKDIR /src/FRONTEND
COPY FRONTEND/package*.json ./
RUN npm ci
COPY FRONTEND/ ./
COPY AISERVICE/web/ /src/AISERVICE/web/
COPY DATABASE/storefront/ /src/DATABASE/storefront/
COPY DATABASE/data/ /src/DATABASE/data/
ENV VITE_API_BASE_URL=/api
RUN npm run build && cp public/favicon.svg dist/

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY BACKEND/NovaPc.Api.csproj BACKEND/
RUN dotnet restore BACKEND/NovaPc.Api.csproj

COPY BACKEND/ BACKEND/
COPY DATABASE/ DATABASE/
COPY AISERVICE/ AISERVICE/
RUN dotnet publish BACKEND/NovaPc.Api.csproj \
    --configuration Release \
    --output /app/publish \
    --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish/ .
COPY --from=storefront /src/FRONTEND/dist/ ./wwwroot/

ENV ASPNETCORE_HTTP_PORTS=10000
EXPOSE 10000

ENTRYPOINT ["dotnet", "NovaPc.Api.dll"]
